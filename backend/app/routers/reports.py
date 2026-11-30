"""Reports router — create, read, search, update, delete, and image management."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models.report import ReportCategory, ReportStatus, ReportType
from app.models.user import User
from app.schemas.auth import MessageResponse
from app.schemas.report import ReportCreate, ReportListResponse, ReportResponse, ReportUpdate
from app.services.report import (
    create_report,
    delete_report,
    get_report_by_id,
    list_my_reports,
    list_reports,
    update_report,
)

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post(
    "",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new lost or found report with optional photo",
)
async def create_report_endpoint(
    type: ReportType = Form(...),
    name: str = Form(..., min_length=1, max_length=200),
    description: str = Form(..., min_length=1),
    category: ReportCategory = Form(...),
    location: str = Form(..., min_length=1, max_length=300),
    event_date: date = Form(...),
    file: UploadFile | None = File(default=None),
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new lost or found report with optional photo upload."""
    report_data = ReportCreate(
        type=type,
        name=name,
        description=description,
        category=category,
        location=location,
        event_date=event_date,
    )
    return await create_report(
        db,
        user=current_user,
        data=report_data,
        file=file,
        background_tasks=background_tasks,
    )


@router.get(
    "",
    response_model=ReportListResponse,
    summary="Search and filter public visible reports",
)
async def list_reports_endpoint(
    type: ReportType | None = Query(default=None, description="Filter by lost or found"),
    category: ReportCategory | None = Query(default=None, description="Filter by category"),
    status: ReportStatus | None = Query(default=None, description="Filter by status"),
    date_from: date | None = Query(default=None, description="Event date on or after"),
    date_to: date | None = Query(default=None, description="Event date on or before"),
    search: str | None = Query(default=None, description="Text search on name, description, location"),
    sort: str = Query(default="newest", description="Sort order: newest or oldest"),
    page: int = Query(default=1, ge=1, description="Page number"),
    limit: int = Query(default=20, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Search and filter reports with pagination. Returns only visible reports."""
    items, total, total_pages = await list_reports(
        db,
        report_type=type,
        category=category,
        report_status=status,
        date_from=date_from,
        date_to=date_to,
        search=search,
        sort=sort,
        page=page,
        limit=limit,
    )
    return ReportListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get(
    "/my",
    response_model=ReportListResponse,
    summary="List reports created by the current user",
)
async def list_my_reports_endpoint(
    type: ReportType | None = Query(default=None, description="Filter by lost or found"),
    status: ReportStatus | None = Query(default=None, description="Filter by status"),
    page: int = Query(default=1, ge=1, description="Page number"),
    limit: int = Query(default=20, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List reports created by the current user with status tracking."""
    items, total, total_pages = await list_my_reports(
        db,
        user_id=current_user.id,
        report_type=type,
        report_status=status,
        page=page,
        limit=limit,
    )
    return ReportListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.get(
    "/{id}",
    response_model=ReportResponse,
    summary="Get details of a single report",
)
async def get_report_endpoint(
    id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fetch report details by ID."""
    return await get_report_by_id(db, id, current_user=current_user)


@router.patch(
    "/{id}",
    response_model=ReportResponse,
    summary="Update report details, status, or remove photo",
)
async def update_report_endpoint(
    id: UUID,
    body: ReportUpdate,
    background_tasks: BackgroundTasks = BackgroundTasks(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update report fields, status, or remove photo.

    Resolving requires a confirmed match or admin action.
    """
    return await update_report(
        db,
        report_id=id,
        user=current_user,
        data=body,
        background_tasks=background_tasks,
    )


@router.post(
    "/{id}/image",
    response_model=ReportResponse,
    summary="Upload or replace photo for an existing report",
)
async def upload_report_image_endpoint(
    id: UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload or replace a report photo (JPEG/PNG/WebP, max 5 MB)."""
    return await update_report(
        db,
        report_id=id,
        user=current_user,
        data=ReportUpdate(),
        file=file,
    )


@router.delete(
    "/{id}/image",
    response_model=ReportResponse,
    summary="Remove photo from an existing report",
)
async def delete_report_image_endpoint(
    id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove the photo from an existing report."""
    return await update_report(
        db,
        report_id=id,
        user=current_user,
        data=ReportUpdate(remove_image=True),
    )


@router.delete(
    "/{id}",
    response_model=MessageResponse,
    summary="Delete a report",
)
async def delete_report_endpoint(
    id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a report and any associated Cloudinary image."""
    await delete_report(db, report_id=id, user=current_user)
    return MessageResponse(detail="REPORT_DELETED")
