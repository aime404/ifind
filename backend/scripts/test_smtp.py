"""Script to test real Gmail SMTP connection."""

import asyncio
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.config import settings
from app.services.email import send_email


async def main():
    recipient = "aimemaurice05@gmail.com"
    print(f"SMTP Configuration Check:")
    print(f"  SMTP_HOST: {settings.SMTP_HOST}")
    print(f"  SMTP_PORT: {settings.SMTP_PORT}")
    print(f"  SMTP_USER: {settings.SMTP_USER}")
    print(f"  EMAIL_FROM: {settings.EMAIL_FROM}")
    print(f"  SMTP_APP_PASSWORD configured: {bool(settings.SMTP_APP_PASSWORD)}")

    if not settings.SMTP_APP_PASSWORD:
        print("ERROR: SMTP_APP_PASSWORD is not set in backend/.env!")
        sys.exit(1)

    print(f"\nAttempting to send test email to {recipient}...")
    success = await send_email(
        to_email=recipient,
        subject="iFind — Real SMTP Test Verification",
        body_text="Hello,\n\nThis is a real test email from your local iFind instance to verify that Gmail SMTP integration is working properly.\n\nBest regards,\niFind System",
    )
    if success:
        print("SUCCESS: Real test email sent successfully!")
    else:
        print("FAILURE: Email could not be sent. Check your SMTP settings and app password.")
        sys.exit(2)


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
