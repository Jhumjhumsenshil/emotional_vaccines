
# from typing import Optional
# from sqlalchemy import func, desc

import logging
from fastapi import APIRouter, Depends, HTTPException, status, Request, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, desc, case
from datetime import date, timedelta
from app.schemas import WatchLogRequest

from app.models import VideoWatchLog

from typing import List, Optional
from app.auth import verify_access_token



from app.db import get_db
from app.models import User, Role, Permission
from app import models, schemas

logger = logging.getLogger("uvicorn.error")

router = APIRouter(prefix="/api/videos")

@router.get("/stats/by-video")
def get_stats_by_video(
    customer_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    query = db.query(
        models.VideoClickModel.video_id,
        func.coalesce(func.max(models.VideoClickModel.video_title), models.VideoClickModel.video_id).label("video_title"),
        func.count(models.VideoClickModel.id).label("click_events"),
        func.coalesce(func.sum(models.VideoClickModel.count), 0).label("total_viewers"),
        func.count(func.distinct(models.VideoClickModel.customer_id)).label("unique_customers"),
    )

    if customer_id:
        query = query.filter(models.VideoClickModel.customer_id == customer_id)

    video_rows = (
        query.group_by(models.VideoClickModel.video_id)
        .order_by(desc("total_viewers"))
        .all()
    )

    # Fetch customer-level breakdown per video
    customer_breakdown_query = (
        db.query(
            models.VideoClickModel.video_id,
            models.CustomerModel.id.label("customer_id"),
            models.CustomerModel.name.label("customer_name"),
            models.CustomerModel.email.label("customer_email"),
            func.count(models.VideoClickModel.id).label("clicks"),
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("viewer_count"),
        )
        .join(models.CustomerModel, models.CustomerModel.id == models.VideoClickModel.customer_id)
    )

    if customer_id:
        customer_breakdown_query = customer_breakdown_query.filter(
            models.VideoClickModel.customer_id == customer_id
        )

    customer_rows = (
        customer_breakdown_query.group_by(
            models.VideoClickModel.video_id,
            models.CustomerModel.id,
            models.CustomerModel.name,
            models.CustomerModel.email,
        )
        .order_by(desc("viewer_count"))
        .all()
    )

    # Group customer details under each video_id
    customers_by_video: dict = {}
    for row in customer_rows:
        customers_by_video.setdefault(row.video_id, []).append({
            "customer_id": row.customer_id,
            "customer_name": row.customer_name,
            "customer_email": row.customer_email,
            "clicks": row.clicks,
            "viewer_count": int(row.viewer_count),
        })

    return [
        {
            "video_id": row.video_id,
            "video_title": row.video_title,
            "click_events": row.click_events,
            "total_viewers": int(row.total_viewers),
            "unique_customers": row.unique_customers,
            "customers": customers_by_video.get(row.video_id, []),
        }
        for row in video_rows
    ]

@router.post("/track-click", status_code=status.HTTP_201_CREATED)
def track_video_click(payload: schemas.VideoClickCreate, db: Session = Depends(get_db)):
    click_record = models.VideoClickModel(
        customer_id=payload.customer_id,
        video_id=str(payload.video_id),
        video_title=payload.video_title,
        language=payload.language,
        count=payload.count if payload.count and payload.count > 0 else 1,
    )
    db.add(click_record)
    db.commit()
    db.refresh(click_record)
    return {"status": "recorded", "clicks_added": click_record.count}



@router.get("/stats/customer/{customer_id}")
def get_stats_for_customer(
    customer_id: int,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
):
    customer = (
        db.query(models.CustomerModel)
        .filter(models.CustomerModel.id == customer_id)
        .first()
    )
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    base_filter = [models.VideoClickModel.customer_id == customer_id]
    if start_date:
        base_filter.append(func.date(models.VideoClickModel.clicked_at) >= start_date)
    if end_date:
        base_filter.append(func.date(models.VideoClickModel.clicked_at) <= end_date)

    # 1. Summary KPIs for this customer
    summary_row = (
        db.query(
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("total_views"),
            func.count(models.VideoClickModel.id).label("total_click_events"),
            func.count(func.distinct(models.VideoClickModel.video_id)).label("distinct_videos"),
            func.coalesce(
                func.sum(
                    case((models.VideoClickModel.language == "EN", models.VideoClickModel.count), else_=0)
                ),
                0,
            ).label("en_views"),
            func.coalesce(
                func.sum(
                    case((models.VideoClickModel.language == "SP", models.VideoClickModel.count), else_=0)
                ),
                0,
            ).label("sp_views"),
            func.max(models.VideoClickModel.clicked_at).label("last_watched_at"),
        )
        .filter(*base_filter)
        .one()
    )

    # 2. Per-video breakdown for this customer
    video_rows = (
        db.query(
            models.VideoClickModel.video_id,
            func.coalesce(
                func.max(models.VideoClickModel.video_title),
                models.VideoClickModel.video_id,
            ).label("video_title"),
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("total_views"),
            func.coalesce(
                func.sum(
                    case((models.VideoClickModel.language == "EN", models.VideoClickModel.count), else_=0)
                ),
                0,
            ).label("en_views"),
            func.coalesce(
                func.sum(
                    case((models.VideoClickModel.language == "SP", models.VideoClickModel.count), else_=0)
                ),
                0,
            ).label("sp_views"),
            func.max(models.VideoClickModel.clicked_at).label("last_watched_at"),
        )
        .filter(*base_filter)
        .group_by(models.VideoClickModel.video_id)
        .order_by(desc("total_views"))
        .all()
    )

    # 3. Recent click history (latest 25 events)
    recent_rows = (
        db.query(models.VideoClickModel)
        .filter(*base_filter)
        .order_by(desc(models.VideoClickModel.clicked_at))
        .limit(25)
        .all()
    )

    return {
        "customer": {
            "id": customer.id,
            "name": customer.name,
            "email": customer.email,
        },
        "summary": {
            "total_views": int(summary_row.total_views),
            "total_click_events": int(summary_row.total_click_events),
            "distinct_videos": int(summary_row.distinct_videos),
            "en_views": int(summary_row.en_views),
            "sp_views": int(summary_row.sp_views),
            "last_watched_at": summary_row.last_watched_at,
        },
        "videos": [
            {
                "video_id": r.video_id,
                "video_title": r.video_title,
                "total_views": int(r.total_views),
                "en_views": int(r.en_views),
                "sp_views": int(r.sp_views),
                "last_watched_at": r.last_watched_at,
            }
            for r in video_rows
        ],
        "recent_activity": [
            {
                "id": item.id,
                "video_id": item.video_id,
                "video_title": item.video_title,
                "language": item.language,
                "count": item.count,
                "clicked_at": item.clicked_at,
            }
            for item in recent_rows
        ],
    }


@router.get("/stats/dashboard")
def get_dashboard_stats(
    customer_id: Optional[int] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    db: Session = Depends(get_db),
):
    base_filters = []
    selected_customer = None

    if customer_id is not None:
        selected_customer = (
            db.query(models.CustomerModel)
            .filter(models.CustomerModel.id == customer_id)
            .first()
        )
        if not selected_customer:
            raise HTTPException(status_code=404, detail="Customer not found")
        base_filters.append(models.VideoClickModel.customer_id == customer_id)

    if start_date:
        base_filters.append(func.date(models.VideoClickModel.clicked_at) >= start_date)
    if end_date:
        base_filters.append(func.date(models.VideoClickModel.clicked_at) <= end_date)

    # 1. All customers list for dropdown (filtered by date range if provided)
    customer_list_query = (
        db.query(
            models.CustomerModel.id.label("customer_id"),
            models.CustomerModel.name.label("customer_name"),
            models.CustomerModel.email.label("customer_email"),
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("total_views"),
            func.count(func.distinct(models.VideoClickModel.video_id)).label("distinct_videos"),
            func.coalesce(
                func.sum(
                    case(
                        (models.VideoClickModel.language == "EN", models.VideoClickModel.count),
                        else_=0,
                    )
                ),
                0,
            ).label("en_views"),
            func.coalesce(
                func.sum(
                    case(
                        (models.VideoClickModel.language == "SP", models.VideoClickModel.count),
                        else_=0,
                    )
                ),
                0,
            ).label("sp_views"),
            func.max(models.VideoClickModel.clicked_at).label("last_watched_at"),
        )
        .join(
            models.VideoClickModel,
            models.VideoClickModel.customer_id == models.CustomerModel.id,
        )
    )
    if start_date:
        customer_list_query = customer_list_query.filter(
            func.date(models.VideoClickModel.clicked_at) >= start_date
        )
    if end_date:
        customer_list_query = customer_list_query.filter(
            func.date(models.VideoClickModel.clicked_at) <= end_date
        )

    customer_rows = (
        customer_list_query.group_by(
            models.CustomerModel.id,
            models.CustomerModel.name,
            models.CustomerModel.email,
        )
        .order_by(desc("total_views"))
        .all()
    )

    # 2. Overview KPIs
    summary_row = (
        db.query(
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("total_views"),
            func.count(models.VideoClickModel.id).label("total_click_events"),
            func.count(func.distinct(models.VideoClickModel.customer_id)).label("unique_customers"),
            func.count(func.distinct(models.VideoClickModel.video_id)).label("unique_videos"),
        )
        .filter(*base_filters)
        .one()
    )

    total_views = int(summary_row.total_views or 0)
    total_click_events = int(summary_row.total_click_events or 0)
    unique_customers = int(summary_row.unique_customers or 0)
    unique_videos = int(summary_row.unique_videos or 0)

    # Period-over-period growth comparison if dates are provided
    views_growth = 0.0
    engagement_growth = 0.0
    if start_date and end_date:
        span_days = max((end_date - start_date).days + 1, 1)
        prev_end = start_date - timedelta(days=1)
        prev_start = prev_end - timedelta(days=span_days - 1)

        prev_filters = [
            func.date(models.VideoClickModel.clicked_at) >= prev_start,
            func.date(models.VideoClickModel.clicked_at) <= prev_end,
        ]
        if customer_id is not None:
            prev_filters.append(models.VideoClickModel.customer_id == customer_id)

        prev_row = (
            db.query(
                func.coalesce(func.sum(models.VideoClickModel.count), 0).label("prev_views"),
                func.count(models.VideoClickModel.id).label("prev_events"),
            )
            .filter(*prev_filters)
            .one()
        )
        prev_views = int(prev_row.prev_views or 0)
        prev_events = int(prev_row.prev_events or 0)

        if prev_views > 0:
            views_growth = round(((total_views - prev_views) / prev_views) * 100, 1)
        if prev_events > 0:
            engagement_growth = round(((total_click_events - prev_events) / prev_events) * 100, 1)

    # 3. Timeseries grouped by date
    ts_rows = (
        db.query(
            func.date(models.VideoClickModel.clicked_at).label("click_date"),
            func.coalesce(func.sum(models.VideoClickModel.count), 0).label("views"),
            func.count(models.VideoClickModel.id).label("events"),
        )
        .filter(*base_filters)
        .group_by(func.date(models.VideoClickModel.clicked_at))
        .order_by(func.date(models.VideoClickModel.clicked_at))
        .all()
    )

    timeseries = [
        {
            "date": str(r.click_date),
            "views": int(r.views),
            "engagement": int(r.events),
            "shares": int(r.events),
        }
        for r in ts_rows
    ]

    # 4. Views by video (joined with VideoModel if available for category/description/tags)
    video_query = db.query(
        models.VideoClickModel.video_id,
        func.coalesce(
            func.max(models.VideoClickModel.video_title),
            models.VideoClickModel.video_id,
        ).label("video_title"),
        func.coalesce(func.sum(models.VideoClickModel.count), 0).label("views"),
        func.count(models.VideoClickModel.id).label("engagement"),
    ).filter(*base_filters)

    video_rows = (
        video_query.group_by(models.VideoClickModel.video_id)
        .order_by(desc("views"))
        .all()
    )

    # Fetch metadata from VideoModel if your app has a videos table
    video_meta_map = {}
    if hasattr(models, "VideoModel"):
        #video_ids = [str(r.video_id) for r in video_rows]
        video_ids = []
        for r in video_rows:
            try:
                video_ids.append(int(r.video_id))
            except (TypeError, ValueError):
                continue
        if video_ids:
            meta_rows = (
                db.query(models.VideoModel)
                .filter(models.VideoModel.id.in_(video_ids))
                .all()
            )
            for m in meta_rows:
                video_meta_map[str(m.id)] = {
                    "category": getattr(m, "category", None) or "General",
                    "description": getattr(m, "description", None) or "",
                    "tags": getattr(m, "tags", None) or [],
                }

    views_by_video = []
    category_totals: dict[str, dict] = {}

    for r in video_rows:
        vid_str = str(r.video_id)
        meta = video_meta_map.get(
            vid_str, {"category": "General", "description": "", "tags": []}
        )
        v_views = int(r.views)
        v_eng = int(r.engagement)

        views_by_video.append(
            {
                "id": vid_str,
                "title": r.video_title or vid_str,
                "views": v_views,
                "engagement": v_eng,
                "category": meta["category"],
                "description": meta["description"],
                "tags": meta["tags"] if isinstance(meta["tags"], list) else [],
            }
        )

        cat_name = meta["category"]
        if cat_name not in category_totals:
            category_totals[cat_name] = {"reach": 0, "engagement": 0}
        category_totals[cat_name]["reach"] += v_views
        category_totals[cat_name]["engagement"] += v_eng

    category_performance = [
        {
            "category": cat_name,
            "reach": data["reach"],
            "avgEngagementRate": (
                round((data["engagement"] / data["reach"]) * 100, 1)
                if data["reach"] > 0
                else 0.0
            ),
        }
        for cat_name, data in sorted(
            category_totals.items(), key=lambda x: x[1]["reach"], reverse=True
        )
    ]

    # 5. Recent activity from latest video_clicks rows
    recent_query = db.query(
        models.VideoClickModel,
        models.CustomerModel.name.label("customer_name"),
    ).join(
        models.CustomerModel,
        models.CustomerModel.id == models.VideoClickModel.customer_id,
    )
    if base_filters:
        recent_query = recent_query.filter(*base_filters)

    recent_rows = (
        recent_query.order_by(desc(models.VideoClickModel.clicked_at))
        .limit(8)
        .all()
    )

    recent_activities = [
        {
            "id": f"click-{row.VideoClickModel.id}",
            "title": (
                f"{row.customer_name} watched "
                f"'{row.VideoClickModel.video_title or row.VideoClickModel.video_id}' "
                f"({row.VideoClickModel.language})"
            ),
            "time": (
                row.VideoClickModel.clicked_at.strftime("%b %d, %H:%M")
                if row.VideoClickModel.clicked_at
                else "Recently"
            ),
            "type": "outreach",
        }
        for row in recent_rows
    ]

    conversion_rate = (
        round((unique_videos / unique_customers) * 100, 1)
        if unique_customers > 0
        else 0.0
    )

    return {
        "customer": (
            {
                "id": selected_customer.id,
                "name": selected_customer.name,
                "email": selected_customer.email,
            }
            if selected_customer
            else None
        ),
        "customers": [
            {
                "customer_id": c.customer_id,
                "customer_name": c.customer_name,
                "customer_email": c.customer_email,
                "total_views": int(c.total_views),
                "distinct_videos": int(c.distinct_videos),
                "en_views": int(c.en_views),
                "sp_views": int(c.sp_views),
                "last_watched_at": c.last_watched_at,
            }
            for c in customer_rows
        ],
        "overview": {
            "totalViews": total_views,
            "viewsGrowthPercent": views_growth,
            "totalEngagement": total_click_events,
            "engagementGrowthPercent": engagement_growth,
            "activeRecipients": unique_customers,
            "recipientsGrowthPercent": 0.0,
            "campaignConversionRate": conversion_rate,
            "conversionGrowthPercent": 0.0,
        },
        "timeseries": timeseries,
        "viewsByVideo": views_by_video,
        "categoryPerformance": category_performance,
        "recentActivities": recent_activities,
    }


@router.post("/watch-log")
def log_video_watch(
    payload: WatchLogRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    client_ip = (
        request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or (request.client.host if request.client else None)
    )

    entry = VideoWatchLog(
        customer_id=payload.customer_id,
        project_id=payload.project_id,
        video_id=payload.video_id,
        language=(payload.language or "EN").upper(),
        event_type=payload.event_type,
        watch_time_seconds=max(0, payload.position_seconds),
        completed=payload.completed,
        ip_address=client_ip,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)

    return {"id": entry.id, "status": "saved", "event_type": entry.event_type}


@router.get("/watch-log")
def get_latest_watch_log(
    customer_id: int = Query(...),
    video_id: int = Query(...),
    language: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(VideoWatchLog).filter(
        VideoWatchLog.customer_id == customer_id,
        VideoWatchLog.video_id == video_id,
    )
    if language:
        query = query.filter(VideoWatchLog.language == language)

    #logger.info("Compiled SQL: %s", str(query.statement.compile(engine)))

    latest = query.order_by(desc(VideoWatchLog.id)).first()

    if not latest:
        return {
            "found": False,
            "watch_time_seconds": 0,
            "completed": False,
            "event_type": None,
        }

    saved_pos = float(latest.watch_time_seconds or 0)
    return {
        "found": True,
        "watch_time_seconds": 0 if latest.completed else saved_pos,
        "completed": bool(latest.completed),
        "event_type": latest.event_type,
        "language": latest.language,
    }