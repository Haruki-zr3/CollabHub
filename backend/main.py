import os
import re
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from database import init_db
from routers import auth, collaborations, notifications, problems, tasks, users
from security import verify_access_token


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="CollabHub API", lifespan=lifespan)


@app.middleware("http")
async def require_access_token(request, call_next):
    path = request.url.path
    if request.method == "OPTIONS" or path.startswith("/api/auth/"):
        return await call_next(request)
    public_read = request.method == "GET" and (
        path in {"/api/problems", "/api/users"}
        or re.fullmatch(r"/api/(?:problems|users)/\d+", path)
    )
    if public_read:
        return await call_next(request)

    authorization = request.headers.get("authorization", "")
    scheme, _, credential = authorization.partition(" ")
    if scheme.lower() != "bearer" or not credential:
        return JSONResponse(status_code=401, content={"detail": "Sign in to continue."})
    try:
        user_id = verify_access_token(credential)
    except RuntimeError as exc:
        return JSONResponse(status_code=503, content={"detail": str(exc)})
    except ValueError:
        return JSONResponse(status_code=401, content={"detail": "Your session is invalid or expired. Sign in again."})

    actor_id = request.query_params.get("user_id") or request.query_params.get("follower_id")
    if actor_id and actor_id.isdigit() and int(actor_id) != user_id:
        return JSONResponse(status_code=403, content={"detail": "You cannot act as another user."})
    user_profile_path = re.fullmatch(r"/api/users/(\d+)", path)
    if (
        request.method == "PATCH"
        and user_profile_path
        and int(user_profile_path.group(1)) != user_id
    ):
        return JSONResponse(status_code=403, content={"detail": "You cannot update another user's profile."})
    request.state.user_id = user_id
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "FRONTEND_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(problems.router, prefix="/api")
app.include_router(collaborations.router, prefix="/api")
app.include_router(tasks.router, prefix="/api")
app.include_router(notifications.router, prefix="/api")


@app.get("/")
def home():
    return {"message": "CollabHub API is running"}
