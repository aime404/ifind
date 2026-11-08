"""Email service using aiosmtplib for asynchronous transactional email delivery.

Supports password reset, email change verification, and notification emails
in English, French, and Kinyarwanda.
"""

import logging
from email.message import EmailMessage

import aiosmtplib

from app.config import settings

logger = logging.getLogger("ifind.email")

EMAIL_SUBJECTS = {
    "password_reset": {
        "en": "iFind — Password Reset Verification Code",
        "fr": "iFind — Code de réinitialisation du mot de passe",
        "rw": "iFind — Kode yo guhindura ijambobanga",
    },
    "email_change_verify": {
        "en": "iFind — Verify Your New Email Address",
        "fr": "iFind — Vérifiez votre nouvelle adresse e-mail",
        "rw": "iFind — Emeza aderesi nshya ya imeri",
    },
    "email_change_notice": {
        "en": "iFind — Email Change Request Notification",
        "fr": "iFind — Notification de demande de changement d'e-mail",
        "rw": "iFind — Kumenyeshwa ubusabe bwo guhindura imeri",
    },
}


async def send_email(
    to_email: str,
    subject: str,
    body_text: str,
    body_html: str | None = None,
) -> bool:
    """Send an email asynchronously via SMTP.

    Returns True if sent, False if SMTP is unconfigured or send failed.
    """
    if not (settings.SMTP_USER and settings.SMTP_APP_PASSWORD):
        logger.debug(
            "SMTP credentials not configured. Skipping email to %s with subject '%s'",
            to_email,
            subject,
        )
        return False

    sender = settings.EMAIL_FROM or settings.SMTP_USER

    message = EmailMessage()
    message["From"] = sender
    message["To"] = to_email
    message["Subject"] = subject
    message.set_content(body_text)
    if body_html:
        message.add_alternative(body_html, subtype="html")

    try:
        use_tls = settings.SMTP_PORT == 465
        start_tls = settings.SMTP_PORT == 587

        await aiosmtplib.send(
            message,
            hostname=settings.SMTP_HOST,
            port=settings.SMTP_PORT,
            username=settings.SMTP_USER,
            password=settings.SMTP_APP_PASSWORD,
            use_tls=use_tls,
            start_tls=start_tls,
            timeout=15,
        )
        logger.info("Successfully sent email to %s", to_email)
        return True
    except Exception as e:
        logger.warning("Failed to send email to %s: %s", to_email, e)
        return False


async def send_password_reset_email(to_email: str, code: str, lang: str = "en") -> bool:
    """Send a 6-digit password reset verification code."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["password_reset"][lang]

    if lang == "fr":
        text = (
            f"Bonjour,\n\n"
            f"Votre code de réinitialisation de mot de passe iFind est : {code}\n\n"
            f"Ce code expirera dans 15 minutes. Si vous n'avez pas demandé cette réinitialisation, veuillez ignorer ce message.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho,\n\n"
            f"Kode yawe yo guhindura ijambobanga kuri iFind ni : {code}\n\n"
            f"Iyi kode irangira mu minota 15. Niba utabisabye, wirengagize ubu butumwa.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello,\n\n"
            f"Your iFind password reset verification code is: {code}\n\n"
            f"This code will expire in 15 minutes. If you did not request this reset, please ignore this email.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)


async def send_email_change_verification(to_email: str, code: str, lang: str = "en") -> bool:
    """Send 6-digit verification code to confirm a new email address."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["email_change_verify"][lang]

    if lang == "fr":
        text = (
            f"Bonjour,\n\n"
            f"Vous avez demandé à définir cette adresse e-mail pour votre compte iFind.\n"
            f"Votre code de vérification à 6 chiffres est : {code}\n\n"
            f"Ce code expire dans 15 minutes.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho,\n\n"
            f"Mwasabye gukoresha iyi aderesi ya imeri kuri konti yanyu ya iFind.\n"
            f"Kode yanyu yo kwemeza igizwe n'imibare 6 ni : {code}\n\n"
            f"Iyi kode irangira mu minota 15.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello,\n\n"
            f"You requested to change your iFind account email to this address.\n"
            f"Your 6-digit verification code is: {code}\n\n"
            f"This code will expire in 15 minutes.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)


async def send_email_change_notice(to_email: str, new_email: str, lang: str = "en") -> bool:
    """Notify the current email address that a change request was made."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["email_change_notice"][lang]

    if lang == "fr":
        text = (
            f"Bonjour,\n\n"
            f"Une demande de changement d'adresse e-mail vers '{new_email}' a été initiée sur votre compte iFind.\n"
            f"Si vous n'êtes pas à l'origine de cette demande, veuillez vous connecter immédiatement et sécuriser votre compte.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho,\n\n"
            f"Hari ubusabe bwo guhindura imeri yawe ikajya kuri '{new_email}' kuri konti yawe ya iFind.\n"
            f"Niba atari wowe wabikoze, fungura konti yawe uyicungire umutekano byihuse.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello,\n\n"
            f"A request was made to change your iFind account email address to '{new_email}'.\n"
            f"If you did not initiate this request, please log in and secure your account immediately.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)
