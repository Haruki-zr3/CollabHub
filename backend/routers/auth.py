import os

import psycopg2
from fastapi import APIRouter, HTTPException
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token

from database import db_cursor
from models import user_dict
from schemas import LoginRequest, RegisterRequest
from security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
USER_COLUMNS = "id, name, email, branch, year, entry_number, bio, skills, interests, availability, cgpa, contributions, problems_solved, collaborations, tasks_completed, github, linkedin, privacy_settings"


def auth_response(user, is_new_user=None):
    try:
        access_token, expires_at = create_access_token(user["id"])
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    response = {
        "user": user,
        "accessToken": access_token,
        "tokenType": "bearer",
        "expiresAt": expires_at,
    }
    if is_new_user is not None:
        response["isNewUser"] = is_new_user
    return response


def verify_google_identity(credential: str) -> tuple[str, str]:
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(503, "Google Sign-In is not configured on the server.")
    try:
        identity = id_token.verify_oauth2_token(
            credential,
            GoogleRequest(),
            client_id,
        )
    except (ValueError, GoogleAuthError) as exc:
        raise HTTPException(401, "The Google ID token is invalid or expired.") from exc

    email = str(identity.get("email", "")).strip().lower()
    if identity.get("email_verified") is not True:
        raise HTTPException(403, "Your Google account must have a verified email address.")
    local_part, separator, domain = email.rpartition("@")
    if not separator or not local_part or domain != "smvdu.ac.in":
        raise HTTPException(403, "Use a verified @smvdu.ac.in Google account.")
    subject = identity.get("sub")
    if not isinstance(subject, str) or not subject:
        raise HTTPException(401, "The Google ID token does not contain a valid account ID.")
    return email, subject


@router.post("/register")
def register(payload: RegisterRequest):
    email, google_sub = verify_google_identity(payload.googleIdToken)
    user_id = payload.userId.strip().lower()
    try:
        with db_cursor() as cursor:
            cursor.execute(
                f"SELECT {USER_COLUMNS}, google_sub FROM users WHERE email=%s FOR UPDATE",
                (email,),
            )
            existing = cursor.fetchone()
            if existing:
                if existing[-1] and existing[-1] != google_sub:
                    raise HTTPException(409, "This university email is linked to a different Google account.")
                if not existing[-1]:
                    cursor.execute(
                        "UPDATE users SET google_sub=%s WHERE id=%s AND google_sub IS NULL",
                        (google_sub, existing[0]),
                    )
                user = user_dict(existing[:-1])
                is_new_user = False
            else:
                cursor.execute(
                    f"""INSERT INTO users
                    (username,google_sub,name,email,password_hash,branch,year,entry_number)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING {USER_COLUMNS}""",
                    (user_id, google_sub, payload.name.strip(), email,
                     hash_password(payload.password), payload.branch.strip(),
                     payload.year, payload.entryNumber.strip()),
                )
                user = user_dict(cursor.fetchone())
                is_new_user = True
    except psycopg2.errors.UniqueViolation as exc:
        if exc.diag.constraint_name == "users_email_key":
            detail = "An account with this university email already exists. Sign in with its user ID and password."
        elif exc.diag.constraint_name == "users_google_sub_unique":
            detail = "This Google account is already linked to another CollabHub account."
        else:
            detail = "That user ID is already in use. Choose another one."
        raise HTTPException(409, detail) from exc
    return auth_response(user, is_new_user)


@router.post("/login")
def login(payload: LoginRequest):
    with db_cursor() as cursor:
        cursor.execute(
            f"SELECT {USER_COLUMNS}, password_hash FROM users WHERE LOWER(username)=%s",
            (payload.userId.strip().lower(),),
        )
        row = cursor.fetchone()
    if not row or not verify_password(payload.password, row[-1]):
        raise HTTPException(401, "Invalid user ID or password.")
    return auth_response(user_dict(row[:-1]))
