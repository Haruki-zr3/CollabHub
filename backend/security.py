import base64
import hashlib
import hmac
import json
import os
import time


ACCESS_TOKEN_LIFETIME_SECONDS = 7 * 24 * 60 * 60


def _b64encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _b64decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _jwt_secret() -> bytes:
    secret = os.getenv("JWT_SECRET", "").encode("utf-8")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be configured with at least 32 bytes.")
    return secret


def create_access_token(user_id: int) -> tuple[str, int]:
    now = int(time.time())
    expires_at = now + ACCESS_TOKEN_LIFETIME_SECONDS
    header = _b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64encode(json.dumps(
        {"iss": "collabhub", "sub": str(user_id), "iat": now, "exp": expires_at},
        separators=(",", ":"),
    ).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(_jwt_secret(), signing_input, hashlib.sha256).digest()
    return f"{signing_input.decode('ascii')}.{_b64encode(signature)}", expires_at


def verify_access_token(token: str) -> int:
    try:
        if len(token) > 8192:
            raise ValueError("Invalid access token.")
        header_text, payload_text, signature_text = token.split(".")
        signing_input = f"{header_text}.{payload_text}".encode("ascii")
        signature = _b64decode(signature_text)
        expected = hmac.new(_jwt_secret(), signing_input, hashlib.sha256).digest()
        if not hmac.compare_digest(signature, expected):
            raise ValueError("Invalid access token.")
        header = json.loads(_b64decode(header_text))
        claims = json.loads(_b64decode(payload_text))
        if header != {"alg": "HS256", "typ": "JWT"}:
            raise ValueError("Invalid access token.")
        now = int(time.time())
        if (
            claims.get("iss") != "collabhub"
            or not isinstance(claims.get("sub"), str)
            or not claims["sub"].isdigit()
            or type(claims.get("exp")) is not int
            or claims["exp"] <= now
            or type(claims.get("iat")) is not int
            or claims["iat"] > now + 60
        ):
            raise ValueError("Invalid or expired access token.")
        return int(claims["sub"])
    except (UnicodeDecodeError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
        raise ValueError("Invalid or expired access token.") from exc


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 120_000)
    return f"{base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        salt_text, digest_text = encoded.split("$", 1)
        salt = base64.b64decode(salt_text)
        expected = base64.b64decode(digest_text)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 120_000)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False
