import os
import json
import re
from contextlib import contextmanager

import psycopg2
from dotenv import load_dotenv

load_dotenv()


def get_connection():
    return psycopg2.connect(
        host=os.getenv("DB_HOST", "localhost"),
        database=os.getenv("DB_NAME", "CollabHub"),
        user=os.getenv("DB_USER", "postgres"),
        password=os.getenv("DB_PASSWORD"),
        port=os.getenv("DB_PORT", "5432"),
    )


@contextmanager
def db_cursor():
    connection = get_connection()
    try:
        with connection:
            with connection.cursor() as cursor:
                yield cursor
    finally:
        connection.close()


def init_db():
    with db_cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(80),
                google_sub TEXT,
                name VARCHAR(120) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password TEXT,
                password_hash TEXT NOT NULL,
                branch VARCHAR(120) NOT NULL,
                year INTEGER NOT NULL DEFAULT 1,
                entry_number VARCHAR(80) DEFAULT '',
                bio TEXT DEFAULT '',
                skills JSONB NOT NULL DEFAULT '[]',
                interests JSONB NOT NULL DEFAULT '[]',
                availability VARCHAR(30) NOT NULL DEFAULT 'available',
                cgpa NUMERIC(4, 2),
                contributions INTEGER NOT NULL DEFAULT 0,
                problems_solved INTEGER NOT NULL DEFAULT 0,
                collaborations INTEGER NOT NULL DEFAULT 0,
                tasks_completed INTEGER NOT NULL DEFAULT 0,
                github VARCHAR(255) NOT NULL DEFAULT '',
                linkedin VARCHAR(255) NOT NULL DEFAULT '',
                privacy_settings JSONB NOT NULL DEFAULT '{"profileVisible":true,"showEmail":false,"showCGPA":true,"allowMessages":true,"showActivity":true}',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS problems (
                id SERIAL PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                long_description TEXT DEFAULT '',
                branch VARCHAR(120) NOT NULL,
                problem_type VARCHAR(40) NOT NULL,
                difficulty VARCHAR(30) NOT NULL,
                deadline DATE NOT NULL,
                collaborators_needed INTEGER NOT NULL DEFAULT 1,
                status VARCHAR(30) NOT NULL DEFAULT 'open',
                skills JSONB NOT NULL DEFAULT '[]',
                tags JSONB NOT NULL DEFAULT '[]',
                posted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                views INTEGER NOT NULL DEFAULT 0,
                requests INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS collaborations (
                id SERIAL PRIMARY KEY,
                problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                lead_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                status VARCHAR(30) NOT NULL DEFAULT 'active',
                progress INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE(problem_id, lead_id)
            );
            CREATE TABLE IF NOT EXISTS collaboration_members (
                collaboration_id INTEGER NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                role VARCHAR(30) NOT NULL DEFAULT 'member',
                joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY(collaboration_id, user_id)
            );
            CREATE TABLE IF NOT EXISTS collaboration_join_requests (
                id SERIAL PRIMARY KEY,
                problem_id INTEGER NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
                requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                status VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK(status IN ('pending','accepted','declined')),
                collaboration_id INTEGER REFERENCES collaborations(id) ON DELETE SET NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                UNIQUE(problem_id, requester_id)
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id SERIAL PRIMARY KEY,
                collaboration_id INTEGER NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,
                title VARCHAR(255) NOT NULL,
                description TEXT DEFAULT '',
                assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                priority VARCHAR(30) NOT NULL DEFAULT 'medium',
                due_date DATE NOT NULL,
                status VARCHAR(30) NOT NULL DEFAULT 'todo',
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS collaboration_resources (
                id SERIAL PRIMARY KEY,
                collaboration_id INTEGER NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title VARCHAR(255) NOT NULL,
                url TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS collaboration_activity (
                id SERIAL PRIMARY KEY,
                collaboration_id INTEGER NOT NULL REFERENCES collaborations(id) ON DELETE CASCADE,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                event_type VARCHAR(40) NOT NULL,
                summary VARCHAR(500) NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            CREATE TABLE IF NOT EXISTS notifications (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                type VARCHAR(30) NOT NULL,
                title VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                action_data JSONB NOT NULL DEFAULT '{}',
                read BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        cursor.execute(
            """SELECT column_name FROM information_schema.columns
            WHERE table_name='users'"""
        )
        user_columns = {row[0] for row in cursor.fetchall()}
        missing_columns = {
            "username": "VARCHAR(80)",
            "google_sub": "TEXT",
            "password": "TEXT",
            "password_hash": "TEXT",
            "year": "INTEGER NOT NULL DEFAULT 1",
            "entry_number": "VARCHAR(80) DEFAULT ''",
            "bio": "TEXT DEFAULT ''",
            "interests": "JSONB NOT NULL DEFAULT '[]'",
            "availability": "VARCHAR(30) NOT NULL DEFAULT 'available'",
            "cgpa": "NUMERIC(4, 2)",
            "contributions": "INTEGER NOT NULL DEFAULT 0",
            "problems_solved": "INTEGER NOT NULL DEFAULT 0",
            "collaborations": "INTEGER NOT NULL DEFAULT 0",
            "tasks_completed": "INTEGER NOT NULL DEFAULT 0",
            "github": "VARCHAR(255) NOT NULL DEFAULT ''",
            "linkedin": "VARCHAR(255) NOT NULL DEFAULT ''",
            "privacy_settings": """JSONB NOT NULL DEFAULT '{"profileVisible":true,"showEmail":false,"showCGPA":true,"allowMessages":true,"showActivity":true}'""",
        }
        for column, definition in missing_columns.items():
            if column not in user_columns:
                cursor.execute(f"ALTER TABLE users ADD COLUMN {column} {definition}")
        cursor.execute("SELECT id,email,username FROM users ORDER BY id")
        used_usernames = set()
        for user_id, email, username in cursor.fetchall():
            candidate = (username or (email or "").partition("@")[0]).strip().lower()
            candidate = re.sub(r"[^a-z0-9._-]+", "_", candidate).strip("._-")[:32]
            if len(candidate) < 3:
                candidate = f"student{user_id}"[:32]
            base = candidate
            suffix_number = 0
            while candidate.casefold() in used_usernames:
                suffix_number += 1
                suffix = f"_{user_id}_{suffix_number}"
                candidate = f"{base[:32 - len(suffix)]}{suffix}"
            if username != candidate:
                cursor.execute(
                    "UPDATE users SET username=%s WHERE id=%s",
                    (candidate, user_id),
                )
            used_usernames.add(candidate.casefold())
        cursor.execute("ALTER TABLE users ALTER COLUMN username SET NOT NULL")
        cursor.execute(
            """CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_unique
            ON users(LOWER(username))"""
        )
        cursor.execute(
            """CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique
            ON users(google_sub) WHERE google_sub IS NOT NULL"""
        )
        cursor.execute(
            """ALTER TABLE notifications ADD COLUMN IF NOT EXISTS
            action_data JSONB NOT NULL DEFAULT '{}'"""
        )
        cursor.execute(
            """CREATE TABLE IF NOT EXISTS user_follows (
                follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                followed_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY(follower_id, followed_id),
                CHECK(follower_id <> followed_id)
            )"""
        )
        if "password" in user_columns:
            from security import hash_password

            cursor.execute(
                "SELECT id,password,password_hash FROM users WHERE password IS NOT NULL OR password_hash IS NULL"
            )
            for user_id, password, password_hash in cursor.fetchall():
                password_hash = password_hash or hash_password(
                    password if password else os.urandom(32).hex()
                )
                cursor.execute(
                    "UPDATE users SET password=NULL,password_hash=%s WHERE id=%s",
                    (password_hash, user_id),
                )
