"""Prepare private deployment settings and validate them without contacting providers."""

from dataclasses import dataclass
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import stat

from dotenv import dotenv_values

from app.core.config import Settings


class ProductionConfigurationError(ValueError):
    """An operator must correct configuration before deployment can proceed."""


@dataclass(frozen=True)
class ProductionCheck:
    """A public validation result containing no configuration values or secrets."""

    name: str
    status: str
    message: str


_COPY_NAMES = {
    "LLM_PROVIDER", "LLM_MODEL_NAME", "GEMINI_API_KEY", "OPENAI_API_KEY",
    "GEMINI_THINKING_LEVEL", "GOOGLE_CLIENT_ID", "EMBEDDING_MODEL_NAME",
    "EMBEDDING_BATCH_SIZE", "LLM_TIMEOUT_SECONDS", "LLM_MAX_RETRIES",
    "LLM_MAX_OUTPUT_TOKENS", "MAX_UPLOAD_SIZE_MB", "OCR_ENABLED", "OCR_LANGUAGES",
    "OCR_DPI", "OCR_MAX_PAGES",
} | {name.upper() for name in Settings.model_fields if name.startswith("rag_")}


def _hostname(domain: str) -> str:
    """Require a real DNS hostname, leaving DNS ownership/reachability to the operator."""
    value = domain.strip().lower()
    try:
        ipaddress.ip_address(value)
    except ValueError:
        pass
    else:
        raise ProductionConfigurationError("PUBLIC_DOMAIN must be a public DNS hostname")
    labels = value.split(".")
    if (
        len(value) > 253 or len(labels) < 2
        or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
        or labels[-1] in {"localhost", "local", "test", "example", "invalid", "internal"}
        or value in {"example.com", "example.net", "example.org"}
        or any(value.endswith("." + host) for host in ("example.com", "example.net", "example.org"))
        or not re.search(r"[a-z]", labels[-1])
    ):
        raise ProductionConfigurationError("PUBLIC_DOMAIN must be a public DNS hostname, without a URL or port")
    return value


def _email(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", value):
        raise ProductionConfigurationError("ACME_EMAIL must be a valid operator email address")
    return value


def read_private_environment(path: Path) -> dict[str, str]:
    """Read one owner-private regular dotenv file without shell expansion or interpolation."""
    descriptor: int | None = None
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NONBLOCK | getattr(os, "O_NOFOLLOW", 0))
        info = os.fstat(descriptor)
        if (
            not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077
            or info.st_uid != os.getuid() or info.st_size > 131072
        ):
            raise ProductionConfigurationError("Environment file must be owner-private (0600), regular and bounded")
        with os.fdopen(descriptor, encoding="utf-8") as stream:
            descriptor = None
            content = stream.read(131073)
        names: set[str] = set()
        # Generated configuration uses one assignment per line; rejecting multiline
        # input avoids ambiguous parsing between dotenv and Compose implementations.
        for line in content.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            match = re.fullmatch(r"([A-Z][A-Z0-9_]*)=(.*)", line)
            if not match or match[1] in names:
                raise ProductionConfigurationError("Environment file has invalid or duplicate assignments")
            names.add(match[1])
        from io import StringIO

        values = dict(dotenv_values(stream=StringIO(content), interpolate=False))
        if set(values) != names or any(value is None for value in values.values()):
            raise ProductionConfigurationError("Environment file contains invalid assignments")
        result = {key: value for key, value in values.items() if value is not None}
        if any("$" in value or "\\" in value or any(ord(c) < 32 for c in value) for value in result.values()):
            raise ProductionConfigurationError("Environment values must be literal single-line strings without dollar signs or backslashes")
        return result
    except (OSError, UnicodeError):
        raise ProductionConfigurationError("Cannot read private environment file; check its path and permissions") from None
    finally:
        if descriptor is not None:
            os.close(descriptor)


def _quote(value: str) -> str:
    if any(ord(c) < 32 for c in value) or "$" in value or "\\" in value:
        raise ProductionConfigurationError("Environment values must be literal single-line strings without dollar signs or backslashes")
    return "'" + value.replace("'", "\\'") + "'"


def prepare_production_configuration(
    domain: str, email: str, output: Path, source: Path | None = None,
) -> None:
    """Create an exclusive mode-0600 configuration; importing local settings is opt-in."""
    domain = _hostname(domain)
    email = _email(email)
    values = {
        "PUBLIC_DOMAIN": domain,
        "ACME_EMAIL": email,
        "FRONTEND_BASE_URL": f"https://{domain}",
        "APP_ENV": "production",
        "POSTGRES_PASSWORD": secrets.token_hex(32),
        "JWT_SECRET_KEY": secrets.token_hex(32),
        "CORS_ORIGINS": json.dumps([f"https://{domain}"], separators=(",", ":")),
        "GOOGLE_CLIENT_ID": "",
        "LLM_PROVIDER": "gemini",
        "LLM_MODEL_NAME": "",
        "GEMINI_API_KEY": "",
        "OPENAI_API_KEY": "",
        "DEV_SEED_PASSWORD": "",
        "SMTP_HOST": "",
        "SMTP_PORT": "587",
        "SMTP_FROM_EMAIL": "",
        "SMTP_USERNAME": "",
        "SMTP_PASSWORD": "",
        "SMTP_STARTTLS": "true",
        "SMTP_SSL": "false",
        "EMAIL_VERIFICATION_ENABLED": "false",
        "EMAIL_VERIFICATION_REQUIRED": "false",
        "RAG_REQUIRE_CITATIONS": "true",
        "RAG_CITATION_REPAIR_ATTEMPTS": "1",
    }
    if source is not None:
        current = read_private_environment(source)
        values.update({key: value for key, value in current.items()
                       if key in _COPY_NAMES and key != "RAG_REQUIRE_CITATIONS"})
    content = (
        "# Private runtime configuration. Never commit, publish or include in screenshots.\n"
        "# Configure DNS and Google origins separately before starting the public gateway.\n"
        + "".join(f"{name}={_quote(value)}\n" for name, value in values.items())
    )
    descriptor: int | None = None
    created = False
    try:
        descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        created = True
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            descriptor = None
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
    except FileExistsError:
        raise ProductionConfigurationError("Output already exists; configuration was not overwritten") from None
    except OSError:
        if created:
            output.unlink(missing_ok=True)
        raise ProductionConfigurationError("Cannot create private configuration in the selected directory") from None
    finally:
        if descriptor is not None:
            os.close(descriptor)


def check_production_configuration(path: Path) -> list[ProductionCheck]:
    """Check local configuration only; PASS does not establish public deployment readiness."""
    try:
        env = read_private_environment(path)
    except ProductionConfigurationError as exc:
        return [ProductionCheck("environment", "FAIL", str(exc))]
    checks = [ProductionCheck("environment", "PASS", "Private environment file parsed")]

    def check(name: str, passed: bool, success: str, failure: str) -> None:
        checks.append(ProductionCheck(name, "PASS" if passed else "FAIL", success if passed else failure))

    try:
        domain = _hostname(env.get("PUBLIC_DOMAIN", ""))
        _email(env.get("ACME_EMAIL", ""))
        valid_domain = True
    except ProductionConfigurationError:
        domain = ""
        valid_domain = False
    check("hostname", valid_domain, "Public hostname and ACME email configured", "Set a real PUBLIC_DOMAIN and ACME_EMAIL")
    check("mode", env.get("APP_ENV") == "production" and not env.get("DEV_SEED_PASSWORD"),
          "Production mode without development seed", "Require APP_ENV=production and empty DEV_SEED_PASSWORD")
    check("credentials", bool(re.fullmatch(r"[0-9a-fA-F]{48,}", env.get("POSTGRES_PASSWORD", "")))
          and len(env.get("JWT_SECRET_KEY", "")) >= 32,
          "Database and JWT credentials meet local checks", "Generate a hex database password and a JWT secret of at least 32 characters")
    try:
        origins = json.loads(env.get("CORS_ORIGINS", ""))
    except (ValueError, TypeError):
        origins = None
    check("cors", bool(domain) and origins == [f"https://{domain}"],
          "CORS matches the single HTTPS website origin", "CORS_ORIGINS must be a JSON list containing exactly the HTTPS website origin")
    provider = env.get("LLM_PROVIDER", "")
    key_name = {"gemini": "GEMINI_API_KEY", "openai": "OPENAI_API_KEY"}.get(provider)
    key = env.get(key_name, "") if key_name else ""
    model = env.get("LLM_MODEL_NAME", "")
    check("provider", bool(key_name and key.strip() and model.strip())
          and not any(word in key.lower() for word in ("your-api", "replace-me", "change-me")),
          "Provider/model configured; no API request was made", "Set LLM_PROVIDER, LLM_MODEL_NAME and its backend API key")
    google = env.get("GOOGLE_CLIENT_ID", "")
    check("google", not google or bool(re.fullmatch(r"[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", google)),
          "Google client ID format checked (or Google sign-in disabled)", "GOOGLE_CLIENT_ID must be a Web OAuth client ID")
    try:
        # Populate every field explicitly so ambient shell/backend .env settings
        # cannot silently override the file being reviewed.
        payload = {name: field.get_default(call_default_factory=True) for name, field in Settings.model_fields.items()}
        payload.update({name: env[name.upper()] for name in Settings.model_fields if name.upper() in env})
        payload["cors_origins"] = origins
        payload["database_url"] = "postgresql+psycopg://smart_learning_rag:" + env.get("POSTGRES_PASSWORD", "") + "@postgres:5432/smart_learning_rag"
        settings = Settings(_env_file=None, **payload)
        settings.validate_production()
    except Exception:
        # Pydantic/URL exceptions may contain input values, including secrets.
        check("settings", False, "", "Backend settings are invalid; check types, bounds and required production fields")
    else:
        check("settings", True, "Backend settings satisfy production validation", "")
        if not settings.smtp_host:
            checks.append(ProductionCheck("email", "MANUAL", "SMTP disabled. Password reset and email verification cannot send mail"))
        elif not settings.email_verification_enabled:
            checks.append(ProductionCheck("email", "MANUAL", "Test password recovery delivery. Email verification is disabled"))
        else:
            checks.append(ProductionCheck("email", "MANUAL", "Test receipt of real reset and verification emails before requiring verification"))
    checks.append(ProductionCheck("public_acceptance", "MANUAL", "DNS, TLS, Google Console, storage recovery, load and provider quota still need operator acceptance"))
    return checks
