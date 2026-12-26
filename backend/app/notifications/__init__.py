"""
Alertes : une seule ecriture, plusieurs canaux (telephone, Telegram, email).

Le texte est simple partout. Chaque canal le met en forme lui-meme, ce qui
evite d'avoir a echapper le titre d'une annonce a chaque nouvel appel.
"""
import html
from dataclasses import dataclass, field
from typing import List

from sqlalchemy.orm import Session

from app.config import settings
from app.notifications import push
from app.notifications.email_notif import send_email_notification
from app.notifications.telegram import send_telegram_message


@dataclass
class Alert:
    title: str
    lines: List[str] = field(default_factory=list)
    # Ou mene un appui : une annonce (https://...) ou un ecran de l'app (/collection).
    url: str = "/"


def euros(value: float) -> str:
    """1234.5 -> « 1 234,50 € »"""
    return f"{value:,.2f} €".replace(",", " ").replace(".", ",")


def _telegram_ready() -> bool:
    return bool(settings.telegram_bot_token and settings.telegram_chat_id)


def _email_ready() -> bool:
    return bool(settings.smtp_host and settings.notification_email_to)


def channels() -> List[str]:
    """Canaux regles sur le serveur, en plus des telephones inscrits."""
    return [name for name, ready in (("telegram", _telegram_ready()), ("email", _email_ready())) if ready]


def is_configured(db: Session) -> bool:
    return bool(channels()) or push.has_devices(db)


def notify(db: Session, alert: Alert) -> List[str]:
    """Envoie l'alerte sur tous les canaux configures et rend ceux qui ont
    abouti. Liste vide : rien n'est parti, l'appelant doit reessayer plus tard."""
    text = f"<b>{html.escape(alert.title)}</b>\n\n" + "\n".join(html.escape(line) for line in alert.lines)
    if alert.url.startswith("http"):
        text += f"\n\n{html.escape(alert.url)}"
    sent = []
    if push.send(db, alert.title, "\n".join(filter(None, alert.lines)), alert.url):
        sent.append("push")
    if _telegram_ready() and send_telegram_message(
        settings.telegram_bot_token, settings.telegram_chat_id, text
    ):
        sent.append("telegram")
    if _email_ready() and send_email_notification(
        smtp_host=settings.smtp_host, smtp_port=settings.smtp_port,
        smtp_user=settings.smtp_user, smtp_password=settings.smtp_password,
        to_address=settings.notification_email_to, subject=alert.title,
        body=text.replace("\n", "<br>"),
    ):
        sent.append("email")
    return sent
