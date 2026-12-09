from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Table, func, SmallInteger, Text, JSON, Float, UniqueConstraint
from datetime import datetime
from sqlalchemy.orm import relationship
from app.db import Base

user_roles = Table(
    "user_roles",
    Base.metadata,
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("role_id", Integer, ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
)

role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", Integer, ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
    Column("permission_id", Integer, ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True),
)

class Permission(Base):
    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(100), unique=True, nullable=False)
    description = Column(Text, nullable=True)

    roles = relationship("Role", secondary=role_permissions, back_populates="permissions")


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), unique=True, nullable=False)
    description = Column(String)

    users = relationship("User", secondary=user_roles, back_populates="roles")
    permissions = relationship("Permission", secondary=role_permissions, back_populates="roles")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(80), unique=True, nullable=False)
    name = Column(String(100), nullable=False)
    email = Column(String(120), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    status = Column(String(20), default="pending", nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    roles = relationship("Role", secondary=user_roles, back_populates="users")



    
video_category_association = Table(
    "video_category",
    Base.metadata,
    Column("video_id", Integer, ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True),
    Column("category_id", Integer, ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True)
)

class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False, index=True)
    description = Column(Text, nullable=True)
    slug = Column(String, nullable = True)
    status = Column(SmallInteger, nullable=False)  

    # Many-to-many relationship mapping
    videos = relationship("VideoModel", secondary=video_category_association, back_populates="categories")  


class OrganizationModel(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(100), nullable=False, unique=True)
    description = Column(String(250), nullable=True)
    slug = Column(String(100), nullable=False, unique=True)
    logo_url = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

# Association table for many-to-many relationship
video_tag_association = Table(
    "video_tags",
    Base.metadata,
    Column("video_id", Integer, ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)






class TagModel(Base):
    __tablename__ = "tags"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(100), unique=True, nullable=False)

    videos = relationship("VideoModel", secondary=video_tag_association, back_populates="tags")  

class VideoModel(Base):
    __tablename__ = "videos"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    category_id = Column(Integer, nullable=True)
    default_title = Column(String(255), nullable=False)
    default_description = Column(Text, nullable=True)
    duration_seconds = Column(Integer, nullable=False, default=0)
    default_thumbnail_url = Column(Text, nullable=True)
    is_published = Column(Boolean, nullable=False, default=True)
    is_default = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Relationship to streams
    streams = relationship("VideoStreamModel", back_populates="video", cascade="all, delete-orphan")

    tags = relationship("TagModel", secondary=video_tag_association, back_populates="videos")

    categories = relationship("Category", secondary=video_category_association, back_populates="videos")


class VideoStreamModel(Base):
    __tablename__ = "video_streams"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    video_id = Column(Integer, ForeignKey("videos.id", ondelete="CASCADE"), nullable=False)
    language = Column(String(10), nullable=False)
    stream_url = Column(Text, nullable=False)
    thumbnail_url = Column(Text, nullable=True)
    title = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    video = relationship("VideoModel", back_populates="streams")


class CustomerModel(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)   
    email = Column(String, unique=True, index=True, nullable=False)
    phone = Column(String, nullable=True)
    customer_type = Column(String, nullable=False)
    org_id = Column(Integer, ForeignKey("organizations.id"), nullable=True)
    is_active = Column(Boolean, default=True)

    video_access = Column(JSON, default=list)

    notes = Column(Text, nullable=True)
    
    # 👈 Unique tokens for dynamic secure access links
    consumer_token = Column(String, unique=True, default=lambda: str(uuid.uuid4()))
    champion_token = Column(String, unique=True, default=lambda: str(uuid.uuid4()))  


    selected_videos = relationship("ChampionVideoModel", back_populates="customer", cascade="all, delete-orphan") 



class ChampionVideoModel(Base):
    __tablename__ = "champion_videos"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False)
    video_id = Column(Integer, ForeignKey("videos.id", ondelete="CASCADE"), nullable=False)

    rating = Column(Float, default=0.0)
    selected_language = Column(String, default="EN")
    created_at = Column(DateTime, default=datetime.utcnow)

    # Optional: Ensure a champion can't duplicate the same video entry
    __table_args__ = (
        UniqueConstraint('customer_id', 'video_id', name='uq_champion_video'),
    )

    # Relationships (adjust model names to match your existing codebase)
    customer = relationship("CustomerModel", back_populates="selected_videos")
    video = relationship("VideoModel")


class VideoClickModel(Base):
    __tablename__ = "video_clicks"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    video_id = Column(String, nullable=False, index=True)
    video_title = Column(String, nullable=True)
    language = Column(String, default="EN")
    count = Column(Integer, default=1)  # 👈 Stores group size (e.g., 1, 5, etc.)
    clicked_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class VideoWatchLog(Base):
    __tablename__ = "video_watch_logs"  # Replace with your actual table name

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, nullable=False, index=True)
    project_id = Column(Integer, nullable=True, index=True)
    video_id = Column(Integer, nullable=False, index=True)
    language = Column(String(10), nullable=False, default="EN")
    event_type = Column(String(20), nullable=False)  # "play" | "pause" | "ended"
    watch_time_seconds = Column(Integer, nullable=False, default=0)
    completed = Column(Boolean, nullable=False, default=False)
    ip_address = Column(String(45), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )



          
