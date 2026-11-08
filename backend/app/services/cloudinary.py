"""Cloudinary service for image uploads and deletions."""

import logging
from typing import TypedDict

import cloudinary
import cloudinary.uploader
from fastapi import HTTPException, UploadFile, status

from app.config import settings

logger = logging.getLogger("ifind.cloudinary")

# Max 5 MB
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


class CloudinaryUploadResult(TypedDict):
    url: str
    public_id: str


def init_cloudinary() -> None:
    """Configure Cloudinary credentials."""
    if settings.CLOUDINARY_CLOUD_NAME:
        cloudinary.config(
            cloud_name=settings.CLOUDINARY_CLOUD_NAME,
            api_key=settings.CLOUDINARY_API_KEY,
            api_secret=settings.CLOUDINARY_API_SECRET,
            secure=True,
        )


async def validate_image_file(file: UploadFile) -> bytes:
    """Validate content type and size of an uploaded image file."""
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_IMAGE_FORMAT",
        )

    content = await file.read()
    if len(content) > MAX_IMAGE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="IMAGE_TOO_LARGE",
        )

    # Reset position for potential re-reads
    await file.seek(0)
    return content


def upload_image(
    file_bytes: bytes,
    folder: str = "ifind/reports",
) -> CloudinaryUploadResult:
    """Upload image bytes to Cloudinary and return secure URL and public_id."""
    init_cloudinary()
    try:
        response = cloudinary.uploader.upload(
            file_bytes,
            folder=folder,
            resource_type="image",
        )
        return {
            "url": response["secure_url"],
            "public_id": response["public_id"],
        }
    except Exception as e:
        logger.exception("Failed to upload image to Cloudinary: %s", e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="IMAGE_UPLOAD_FAILED",
        )


def delete_image(public_id: str) -> None:
    """Delete an image from Cloudinary by its public_id."""
    init_cloudinary()
    try:
        cloudinary.uploader.destroy(public_id, resource_type="image")
    except Exception as e:
        logger.warning("Failed to delete Cloudinary asset %s: %s", public_id, e)
