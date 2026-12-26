"""
Configuration centralisée, lue depuis les variables d'environnement (avec
.env chargé automatiquement en local via python-dotenv). Aucune valeur par
défaut n'est fournie pour les secrets (clés API, tokens) : l'app démarre
mais les modules concernés restent inactifs tant qu'ils ne sont pas fournis,
avec un avertissement clair au démarrage plutôt qu'un crash.
"""
import os
from dataclasses import dataclass, field
from typing import Optional

from dotenv import load_dotenv

load_dotenv()


def _get_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    return float(raw) if raw else default


def _get_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    return int(raw) if raw else default


def _get_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


@dataclass
class Settings:
    # --- Base de données ---
    database_url: str = field(
        default_factory=lambda: os.environ.get("DATABASE_URL", "sqlite:///./dev.db")
    )

    # --- Scheduler ---
    check_interval_minutes: int = field(
        default_factory=lambda: _get_int("CHECK_INTERVAL_MINUTES", 20)
    )

    # --- Vinted (scraping) ---
    vinted_enabled: bool = field(default_factory=lambda: _get_bool("VINTED_ENABLED", True))
    vinted_request_delay_seconds: float = field(
        default_factory=lambda: _get_float("VINTED_REQUEST_DELAY_SECONDS", 8.0)
    )
    vinted_search_text: str = field(
        default_factory=lambda: os.environ.get("VINTED_SEARCH_TEXT", "carte one piece")
    )

    # --- Filtre langue (activé par défaut : cartes françaises uniquement,
    # sauf extensions qui n'existent qu'en anglais) ---
    french_only: bool = field(
        default_factory=lambda: os.environ.get("FRENCH_ONLY", "true").lower() != "false"
    )

    # --- Catalogue One Piece et prix Cardmarket ---
    # Fichiers publics quotidiens, sans clé. Voir app/services/catalog.py.
    catalog_sync_enabled: bool = field(
        default_factory=lambda: _get_bool("CATALOG_SYNC_ENABLED", True)
    )

    # --- Accès à la collection ---
    # Vide -> collection ouverte à quiconque connaît l'URL du backend.
    access_code: Optional[str] = field(default_factory=lambda: os.environ.get("ACCESS_CODE") or None)

    # --- Anthropic (scoring qualité par vision) ---
    anthropic_api_key: Optional[str] = field(default_factory=lambda: os.environ.get("ANTHROPIC_API_KEY"))
    vision_model: str = field(default_factory=lambda: os.environ.get("VISION_MODEL", "claude-sonnet-4-6"))

    # --- Notifications ---
    telegram_bot_token: Optional[str] = field(default_factory=lambda: os.environ.get("TELEGRAM_BOT_TOKEN"))
    telegram_chat_id: Optional[str] = field(default_factory=lambda: os.environ.get("TELEGRAM_CHAT_ID"))

    smtp_host: Optional[str] = field(default_factory=lambda: os.environ.get("SMTP_HOST"))
    smtp_port: int = field(default_factory=lambda: _get_int("SMTP_PORT", 587))
    smtp_user: Optional[str] = field(default_factory=lambda: os.environ.get("SMTP_USER"))
    smtp_password: Optional[str] = field(default_factory=lambda: os.environ.get("SMTP_PASSWORD"))
    notification_email_to: Optional[str] = field(default_factory=lambda: os.environ.get("NOTIFICATION_EMAIL_TO"))

    # --- Seuil de notification par défaut (modifiable ensuite via /settings) ---
    default_deal_score_threshold: float = field(
        default_factory=lambda: _get_float("DEFAULT_DEAL_SCORE_THRESHOLD", 70.0)
    )

    def missing_required_for_startup(self) -> list:
        """Retourne les modules qui resteront inactifs faute de config, à
        afficher comme avertissement au démarrage (pas bloquant)."""
        missing = []
        if not self.anthropic_api_key:
            missing.append("Analyse qualité par vision (ANTHROPIC_API_KEY manquant)")
        if not self.telegram_bot_token or not self.telegram_chat_id:
            missing.append("Notifications Telegram (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID manquants)")
        if not self.smtp_host or not self.notification_email_to:
            missing.append("Notifications email (SMTP_HOST / NOTIFICATION_EMAIL_TO manquants)")
        return missing


settings = Settings()
