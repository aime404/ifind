"""Email service using aiosmtplib for asynchronous transactional email delivery.

Supports password reset, email change verification, security notices,
and smart match alerts in English, French, and Kinyarwanda.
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
    "match_found": {
        "en": "iFind — Strong Match Found for Your Report!",
        "fr": "iFind — Correspondance trouvée pour votre signalement !",
        "rw": "iFind — Hagaragaye ikintu gihuye n'icyo mwatangaje!",
    },
    "match_confirmed": {
        "en": "iFind — Match Confirmed by Counterpart!",
        "fr": "iFind — Correspondance confirmée par l'autre utilisateur !",
        "rw": "iFind — Uwashyizeho ikindi kintu yemeje ko bihuye!",
    },
    "match_interest": {
        "en": "iFind — Someone Expressed Interest in Your Found Item!",
        "fr": "iFind — Un utilisateur a manifesté son intérêt pour votre objet trouvé !",
        "rw": "iFind — Hari uwagaragaje ko ikintu mwatoraguye cyaba ari icye!",
    },
    "match_rejected": {
        "en": "iFind — Match Rejected",
        "fr": "iFind — Correspondance rejetée",
        "rw": "iFind — Ubufatanye ntibwemewe",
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


async def send_match_found_email(
    to_email: str,
    recipient_name: str,
    item_name: str,
    match_score: float,
    lang: str = "en",
) -> bool:
    """Send notification when a strong match is identified."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["match_found"][lang]
    pct = int(match_score * 100)

    if lang == "fr":
        text = (
            f"Bonjour {recipient_name},\n\n"
            f"Une forte correspondance ({pct} %) a été trouvée pour votre objet '{item_name}'.\n"
            f"Connectez-vous à iFind pour consulter les détails et entamer la vérification dans le chat.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho {recipient_name},\n\n"
            f"Hagaragaye ikintu gihuye ku kigero cya {pct}% n'ikintu mwatanze cyitwa '{item_name}'.\n"
            f"Koresha iFind urebe amakuru yacyo ndetse utangire ibiganiro byo kugenzura.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello {recipient_name},\n\n"
            f"A strong match ({pct}% confidence) was found for your reported item '{item_name}'.\n"
            f"Log in to iFind to review the item side-by-side and arrange recovery in chat.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)


async def send_match_confirmed_email(
    to_email: str,
    recipient_name: str,
    item_name: str,
    lang: str = "en",
) -> bool:
    """Send notification when a match is confirmed by the other party."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["match_confirmed"][lang]

    if lang == "fr":
        text = (
            f"Bonjour {recipient_name},\n\n"
            f"La correspondance concernant '{item_name}' a été confirmée !\n"
            f"Vous pouvez maintenant finaliser la remise de l'objet et marquer le signalement comme résolu.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho {recipient_name},\n\n"
            f"Ubufatanye ku kintu '{item_name}' bwemejwe!\n"
            f"Ubu mushobora guhererekanya ikintu no kwemeza ko cyakemutse.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello {recipient_name},\n\n"
            f"The match for '{item_name}' has been confirmed by the other party!\n"
            f"You can now complete the item handover and mark your report as resolved.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)


async def send_match_interest_email(
    to_email: str,
    recipient_name: str,
    item_name: str,
    lang: str = "en",
) -> bool:
    """Send notification when a lost-item owner expresses interest in a found item."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["match_interest"][lang]

    if lang == "fr":
        text = (
            f"Bonjour {recipient_name},\n\n"
            f"Un utilisateur a indiqué que l'objet trouvé '{item_name}' pourrait lui appartenir.\n"
            f"Veuillez vous connecter à iFind pour échanger dans le chat et vérifier la correspondance.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho {recipient_name},\n\n"
            f"Hari uwagaragaje ko ikintu mwatoraguye cyitwa '{item_name}' gishobora kuba icye.\n"
            f"Mwareba ubutumwa muri iFind mukaganira mu buryo bw'ibiganiro (chat) kugira ngo mubigenzure.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello {recipient_name},\n\n"
            f"A user has expressed interest in your found item '{item_name}', believing it might be theirs.\n"
            f"Please log in to iFind to verify ownership in chat.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)


async def send_match_rejected_email(
    to_email: str,
    recipient_name: str,
    item_name: str,
    lang: str = "en",
) -> bool:
    """Send notification when a match is rejected."""
    lang = lang if lang in ("en", "fr", "rw") else "en"
    subject = EMAIL_SUBJECTS["match_rejected"][lang]

    if lang == "fr":
        text = (
            f"Bonjour {recipient_name},\n\n"
            f"La correspondance concernant '{item_name}' a été rejetée.\n"
            f"Votre signalement est de nouveau actif dans la recherche de correspondances.\n\n"
            f"L'équipe iFind"
        )
    elif lang == "rw":
        text = (
            f"Muraho {recipient_name},\n\n"
            f"Ubufatanye ku kintu '{item_name}' ntibwemejwe.\n"
            f"Icyo mwatangaje kigarutse muri gahunda yo gushakisha ikindi gihuye nacyo.\n\n"
            f"Ikipe ya iFind"
        )
    else:
        text = (
            f"Hello {recipient_name},\n\n"
            f"The potential match for '{item_name}' was rejected.\n"
            f"Your report remains active and will continue to be matched against new reports.\n\n"
            f"The iFind Team"
        )

    return await send_email(to_email, subject, text)
