from app.config import settings
from app.notifications.email_notif import send_email_notification
from app.notifications.telegram import send_telegram_message


def is_configured() -> bool:
    return bool(
        (settings.telegram_bot_token and settings.telegram_chat_id)
        or (settings.smtp_host and settings.notification_email_to)
    )


def notify(subject: str, text: str) -> bool:
    """Envoie un message sur tous les canaux configures. Vrai si l'un d'eux a
    abouti. `text` accepte les balises HTML simples (<b>)."""
    sent = False
    if settings.telegram_bot_token and settings.telegram_chat_id:
        sent = send_telegram_message(settings.telegram_bot_token, settings.telegram_chat_id, text)
    if settings.smtp_host and settings.notification_email_to:
        sent = send_email_notification(
            smtp_host=settings.smtp_host, smtp_port=settings.smtp_port,
            smtp_user=settings.smtp_user, smtp_password=settings.smtp_password,
            to_address=settings.notification_email_to, subject=subject,
            body=text.replace("\n", "<br>"),
        ) or sent
    return sent
