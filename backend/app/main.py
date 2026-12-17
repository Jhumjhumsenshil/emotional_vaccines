import os
import secrets
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from werkzeug.security import generate_password_hash, check_password_hash
from .auth import create_access_token
from app.organizations_api import router as organizations_router
from app.videos_api import router as videos_router
from app.categories_api import router as categories_router
from app.customers_api import router as customer_router
from app.recipients_api import router as recipients_api
from app.search_videos_api import router as search_videos_api
from app.video_click_api import router as video_click_api

from fastapi.staticfiles import StaticFiles
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.db import get_db
from app.models import User, Role, Permission
from app import models, schemas

from app.auth import verify_access_token

app = FastAPI(title="Video Portal API")
@app.get("/api/health")
def health_check():
    return {
        "status": "connected",
        "message": "Emotional Vaccines API is running"
    }

app = FastAPI(title="Video Portal & EmotionalVaccine API")


app.mount("/static", StaticFiles(directory="uploads"), name="static")


app.include_router(organizations_router)
app.include_router(videos_router)
app.include_router(categories_router)
app.include_router(customer_router)
app.include_router(recipients_api)
app.include_router(search_videos_api)
app.include_router(video_click_api)

# Enable CORS for frontend interactions
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://emotionalvaccines-gnwx.vercel.app",
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:8080",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
@app.get("/health")
def health_check():
    return {"status": "ok", "message": "FastAPI is running"}


# ----------------------------------------------------
# Pydantic Schemas
# ----------------------------------------------------
class RegisterSchema(BaseModel):
    name: str
    email: EmailStr
    password: str
    username: Optional[str] = None


class LoginSchema(BaseModel):
    username: str  # Accepts either username or email
    password: str


class RoleAssignSchema(BaseModel):
    role_name: str


class StatusUpdateSchema(BaseModel):
    is_active: Optional[bool] = None
    status: Optional[str] = None


class AdminUserCreateSchema(BaseModel):
    name: str
    email: EmailStr
    password: Optional[str] = None
    username: Optional[str] = None
    role_name: Optional[str] = None
    is_active: bool = True


class AdminUserUpdateSchema(BaseModel):
    name: str
    email: EmailStr
    username: Optional[str] = None
    password: Optional[str] = None
    role_name: Optional[str] = None
    is_active: Optional[bool] = None



# ----------------------------------------------------
# Auth Endpoints
# ----------------------------------------------------
@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_user(user_data: RegisterSchema, db: Session = Depends(get_db)):
    # Generate username from email if not explicitly provided
    desired_username = user_data.username.strip() if user_data.username and user_data.username.strip() else user_data.email.split("@")[0]

    # 1. Check if email or username already exists
    existing_user = db.query(User).filter(
        (User.email == user_data.email) | (User.username == desired_username)
    ).first()

    if existing_user:
        if existing_user.email == user_data.email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email address already exists."
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This username is already taken. Please choose another."
            )

    # 2. Hash password using scrypt
    raw_password = user_data.password if user_data.password else secrets.token_urlsafe(16)
    hashed_pwd = generate_password_hash(raw_password, method="scrypt")

    # 3. Create new user instance with status "pending", is_active True, NO role assigned
    new_user = User(
        name=user_data.name.strip(),
        username=desired_username,
        email=user_data.email.strip().lower(),
        password_hash=hashed_pwd,
        status="pending",
        is_active=True,
    )

    # 4. Save to database
    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error: {str(e)}"
        )

    return {
        "message": "Registration successful! Your account is waiting for Super Admin approval.",
        "status": "pending",
        "user": {
            "id": new_user.id,
            "name": new_user.name,
            "username": new_user.username,
            "email": new_user.email,
            "status": new_user.status,
            "is_active": new_user.is_active,
            "role": None
        }
    }


@app.post("/api/auth/login")
def login_user(credentials: LoginSchema, db: Session = Depends(get_db)):
    login_identifier = credentials.username.strip()

    # 1. Fetch user by username OR email (with roles eagerly loaded)
    user = db.query(User).options(joinedload(User.roles)).filter(
        (User.username == login_identifier) | (User.email == login_identifier.lower())
    ).first()

    # 2. Validate user presence and verify password hash
    if not user or not check_password_hash(user.password_hash, credentials.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password."
        )

    # If valid, generate the token with an expiration timestamp
    access_token = create_access_token(data={"sub": credentials.username})

    # 3. Check if user is deactivated
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated by the Administrator."
        )

    # 4. Check approval status / role assignment
    # Users with status 'pending' or without any role cannot log in yet
    user_role = user.roles[0].name if (user.roles and len(user.roles) > 0) else None
    if user.status == "pending" or not user_role:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is waiting for Super Admin approval."
        )

    # 5. Return user session data
    return {
        "message": "Login successful",
        "user": {
            "id": user.id,
            "name": user.name,
            "username": user.username,
            "email": user.email,
            "role": user_role,
            "status": user.status,
            "is_active": user.is_active,
            "access_token": access_token, 
            "token_type": "bearer"
        }
    }


# ----------------------------------------------------
# Roles & Admin User Management Endpoints
# ----------------------------------------------------
@app.get("/api/permissions", response_model=list[schemas.PermissionOut], dependencies=[Depends(verify_access_token)])
def get_all_permissions(db: Session = Depends(get_db)):
    return db.query(Permission).order_by(Permission.id.asc()).all()


@app.get("/api/roles", response_model=list[schemas.RoleDetailOut], dependencies=[Depends(verify_access_token)])
def get_roles(db: Session = Depends(get_db)):
    roles = db.query(Role).options(joinedload(Role.permissions), joinedload(Role.users)).order_by(Role.id.asc()).all()
    # Unique across joinedload
    unique_roles = {r.id: r for r in roles}.values()
    return [
        schemas.RoleDetailOut(
            id=r.id,
            name=r.name,
            description=r.description,
            users_count=len(r.users),
            permissions=[
                schemas.PermissionOut(id=p.id, slug=p.slug, description=p.description)
                for p in r.permissions
            ]
        )
        for r in unique_roles
    ]


@app.get("/api/roles/{role_id}", response_model=schemas.RoleDetailOut, dependencies=[Depends(verify_access_token)])
def get_role_by_id(role_id: int, db: Session = Depends(get_db)):
    role = db.query(Role).options(joinedload(Role.permissions), joinedload(Role.users)).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Role with ID {role_id} not found."
        )
    return schemas.RoleDetailOut(
        id=role.id,
        name=role.name,
        description=role.description,
        users_count=len(role.users),
        permissions=[
            schemas.PermissionOut(id=p.id, slug=p.slug, description=p.description)
            for p in role.permissions
        ]
    )


@app.post("/api/roles", response_model=schemas.RoleDetailOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_access_token)])
def create_role(payload: schemas.RoleCreate, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role name cannot be empty."
        )
    
    existing = db.query(Role).filter(func.lower(Role.name) == name.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A role with the name '{name}' already exists."
        )
    
    assigned_permissions = []
    if payload.permission_ids:
        assigned_permissions = db.query(Permission).filter(Permission.id.in_(payload.permission_ids)).all()
    
    new_role = Role(
        name=name,
        description=payload.description.strip() if payload.description else None,
        permissions=assigned_permissions
    )
    
    try:
        db.add(new_role)
        db.commit()
        db.refresh(new_role)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create role: {str(e)}"
        )
    
    return schemas.RoleDetailOut(
        id=new_role.id,
        name=new_role.name,
        description=new_role.description,
        users_count=0,
        permissions=[
            schemas.PermissionOut(id=p.id, slug=p.slug, description=p.description)
            for p in new_role.permissions
        ]
    )


@app.put("/api/roles/{role_id}", response_model=schemas.RoleDetailOut, dependencies=[Depends(verify_access_token)])
def update_role(role_id: int, payload: schemas.RoleUpdate, db: Session = Depends(get_db)):
    role = db.query(Role).options(joinedload(Role.permissions), joinedload(Role.users)).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Role with ID {role_id} not found."
        )
    
    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Role name cannot be empty."
            )
        if role.name == "Super Admin" and name != "Super Admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The name of 'Super Admin' role cannot be modified."
            )
        existing = db.query(Role).filter(func.lower(Role.name) == name.lower(), Role.id != role_id).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Another role with the name '{name}' already exists."
            )
        role.name = name

    if payload.description is not None:
        role.description = payload.description.strip() if payload.description else None

    if payload.permission_ids is not None:
        perms = db.query(Permission).filter(Permission.id.in_(payload.permission_ids)).all()
        role.permissions = perms

    try:
        db.commit()
        db.refresh(role)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update role: {str(e)}"
        )

    return schemas.RoleDetailOut(
        id=role.id,
        name=role.name,
        description=role.description,
        users_count=len(role.users),
        permissions=[
            schemas.PermissionOut(id=p.id, slug=p.slug, description=p.description)
            for p in role.permissions
        ]
    )


@app.delete("/api/roles/{role_id}", dependencies=[Depends(verify_access_token)])
def delete_role(role_id: int, db: Session = Depends(get_db)):
    role = db.query(Role).options(joinedload(Role.users)).filter(Role.id == role_id).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Role with ID {role_id} not found."
        )

    if role.name in ["Super Admin", "Administrator"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"System role '{role.name}' cannot be deleted."
        )

    if role.users and len(role.users) > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete role '{role.name}' because {len(role.users)} user(s) are currently assigned to it. Please reassign those users first."
        )

    try:
        db.delete(role)
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete role: {str(e)}"
        )

    return {"message": f"Role '{role.name}' has been successfully deleted."}



@app.get("/api/admin/users")
def get_all_users(db: Session = Depends(get_db), dependencies=[Depends(verify_access_token)]):
    users = db.query(User).options(joinedload(User.roles)).order_by(User.id.desc()).all()
    user_list = []
    for u in users:
        role_name = u.roles[0].name if u.roles else None
        role_id = u.roles[0].id if u.roles else None
        user_list.append({
            "id": u.id,
            "name": u.name,
            "username": u.username,
            "email": u.email,
            "status": u.status,
            "is_active": u.is_active,
            "role": role_name,
            "role_id": role_id,
            "created_at": u.created_at.isoformat() if u.created_at else None
        })
    return user_list


@app.post("/api/admin/users", status_code=status.HTTP_201_CREATED, dependencies=[Depends(verify_access_token)])
def create_admin_user(user_data: AdminUserCreateSchema, db: Session = Depends(get_db)):
    clean_name = user_data.name.strip()
    clean_email = user_data.email.strip().lower()
    desired_username = (
        user_data.username.strip()
        if user_data.username and user_data.username.strip()
        else clean_email.split("@")[0]
    )

    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required.")
    if user_data.password is not None and len(user_data.password) < 6:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password must be at least 6 characters.")

    existing_user = db.query(User).filter(
        (User.email == clean_email) | (User.username == desired_username)
    ).first()
    if existing_user:
        if existing_user.email == clean_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email address already exists."
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This username is already taken. Please choose another."
        )

    role = None
    if user_data.role_name and user_data.role_name.strip():
        role = db.query(Role).filter(Role.name == user_data.role_name.strip()).first()
        if not role:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Role '{user_data.role_name}' does not exist."
            )

    raw_password = user_data.password if user_data.password else secrets.token_urlsafe(16)
    hashed_pwd = generate_password_hash(raw_password, method="scrypt")
    new_user = User(
        name=clean_name,
        username=desired_username,
        email=clean_email,
        password_hash=hashed_pwd,
        status="approved",
        is_active=user_data.is_active,
    )
    if role:
        new_user.roles = [role]

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error: {str(e)}"
        )

    return {
        "message": f"User '{new_user.name}' created successfully.",
        "user": {
            "id": new_user.id,
            "name": new_user.name,
            "username": new_user.username,
            "email": new_user.email,
            "status": new_user.status,
            "is_active": new_user.is_active,
            "role": role.name if role else None,
            "role_id": role.id if role else None,
            "created_at": new_user.created_at.isoformat() if new_user.created_at else None,
        },
    }


@app.put("/api/admin/users/{user_id}", dependencies=[Depends(verify_access_token)])
def update_admin_user(user_id: int, user_data: AdminUserUpdateSchema, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {user_id} not found."
        )

    clean_name = user_data.name.strip()
    clean_email = user_data.email.strip().lower()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Name is required.")

    clean_username = user_data.username.strip() if user_data.username and user_data.username.strip() else user.username

    if user_data.password is not None and user_data.password != "" and len(user_data.password) < 6:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password must be at least 6 characters.")

    existing_email = db.query(User).filter(User.email == clean_email, User.id != user_id).first()
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists."
        )

    existing_username = db.query(User).filter(User.username == clean_username, User.id != user_id).first()
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This username is already taken. Please choose another."
        )

    assigned_role = None
    if user_data.role_name is not None:
        if user_data.role_name.strip():
            assigned_role = db.query(Role).filter(Role.name == user_data.role_name.strip()).first()
            if not assigned_role:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Role '{user_data.role_name}' does not exist."
                )
            user.roles = [assigned_role]
            if user.status == "pending":
                user.status = "approved"
        else:
            user.roles = []
    else:
        assigned_role = user.roles[0] if user.roles else None

    user.name = clean_name
    user.email = clean_email
    user.username = clean_username
    if user_data.password is not None and user_data.password != "":
        user.password_hash = generate_password_hash(user_data.password, method="scrypt")
    if user_data.is_active is not None:
        user.is_active = user_data.is_active

    try:
        db.commit()
        db.refresh(user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error: {str(e)}"
        )

    current_role = user.roles[0] if user.roles else assigned_role
    return {
        "message": f"User '{user.name}' updated successfully.",
        "user": {
            "id": user.id,
            "name": user.name,
            "username": user.username,
            "email": user.email,
            "status": user.status,
            "is_active": user.is_active,
            "role": current_role.name if current_role else None,
            "role_id": current_role.id if current_role else None,
            "created_at": user.created_at.isoformat() if user.created_at else None,
        },
    }



@app.post("/api/admin/users/{user_id}/role")
def assign_user_role(user_id: int, payload: RoleAssignSchema, db: Session = Depends(get_db), dependencies=[Depends(verify_access_token)]):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {user_id} not found."
        )

    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Role '{payload.role_name}' does not exist."
        )

    # Assign role and approve user
    user.roles = [role]
    user.status = "approved"

    try:
        db.commit()
        db.refresh(user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update user role: {str(e)}"
        )

    return {
        "message": f"Assigned role '{role.name}' and approved {user.name}.",
        "user": {
            "id": user.id,
            "name": user.name,
            "username": user.username,
            "email": user.email,
            "status": user.status,
            "is_active": user.is_active,
            "role": role.name
        }
    }


@app.post("/api/admin/users/{user_id}/status")
def toggle_user_status(user_id: int, payload: StatusUpdateSchema, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {user_id} not found."
        )

    if payload.is_active is not None:
        user.is_active = payload.is_active

    if payload.status is not None:
        user.status = payload.status

    try:
        db.commit()
        db.refresh(user)
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update user status: {str(e)}"
        )

    action_text = "activated" if user.is_active else "deactivated"
    return {
        "message": f"User {user.name} has been {action_text}.",
        "user": {
            "id": user.id,
            "name": user.name,
            "username": user.username,
            "email": user.email,
            "status": user.status,
            "is_active": user.is_active,
            "role": user.roles[0].name if user.roles else None
        }
    }


@app.delete("/api/admin/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), dependencies=[Depends(verify_access_token)]):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {user_id} not found."
        )

    if user.username == "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The root Administrator account cannot be deleted."
        )

    try:
        db.delete(user)
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete user: {str(e)}"
        )

    return {"message": f"User {user.name} ({user.username}) was deleted."}


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    print("Validation Error:", exc.errors())
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "body": exc.body},
    )
