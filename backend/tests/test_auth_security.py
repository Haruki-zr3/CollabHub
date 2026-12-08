import base64
import asyncio
import json
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import HTTPException

import main
from routers.auth import verify_google_identity
from security import ACCESS_TOKEN_LIFETIME_SECONDS, create_access_token, verify_access_token


class JwtTests(unittest.TestCase):
    def test_token_is_signed_for_seven_days_and_rejects_tampering(self):
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-with-at-least-32-bytes-for-auth"}):
            token, expires_at = create_access_token(12)
            self.assertEqual(verify_access_token(token), 12)
            parts = token.split(".")
            claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
            self.assertEqual(claims["exp"], expires_at)
            self.assertEqual(claims["exp"] - claims["iat"], ACCESS_TOKEN_LIFETIME_SECONDS)
            tampered = f"{parts[0]}.{parts[1]}x.{parts[2]}"
            with self.assertRaises(ValueError):
                verify_access_token(tampered)

    def test_expired_tokens_are_rejected(self):
        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-with-at-least-32-bytes-for-auth"}):
            with patch("security.time.time", return_value=1_000):
                token, expires_at = create_access_token(12)
            with patch("security.time.time", return_value=expires_at):
                with self.assertRaises(ValueError):
                    verify_access_token(token)


class GoogleIdentityTests(unittest.TestCase):
    @patch.dict(os.environ, {"GOOGLE_CLIENT_ID": "test-client-id"})
    @patch("routers.auth.id_token.verify_oauth2_token")
    def test_accepts_verified_smvdu_account(self, verify_token):
        verify_token.return_value = {
            "email": "Student@SMVDU.AC.IN",
            "email_verified": True,
            "sub": "google-user-123",
        }

        self.assertEqual(
            verify_google_identity("google-id-token"),
            ("student@smvdu.ac.in", "google-user-123"),
        )

    @patch.dict(os.environ, {"GOOGLE_CLIENT_ID": "test-client-id"})
    @patch("routers.auth.id_token.verify_oauth2_token")
    def test_rejects_other_domains_and_unverified_emails(self, verify_token):
        verify_token.return_value = {
            "email": "student@example.com",
            "email_verified": True,
            "sub": "google-user-123",
        }
        with self.assertRaises(HTTPException) as domain_error:
            verify_google_identity("google-id-token")
        self.assertEqual(domain_error.exception.status_code, 403)

        verify_token.return_value = {
            "email": "student@smvdu.ac.in",
            "email_verified": False,
            "sub": "google-user-123",
        }
        with self.assertRaises(HTTPException) as verification_error:
            verify_google_identity("google-id-token")
        self.assertEqual(verification_error.exception.status_code, 403)


class ApiAuthenticationTests(unittest.TestCase):
    def test_private_routes_require_a_token_matching_the_actor(self):
        async def next_handler(_request):
            return "next"

        request = SimpleNamespace(
            url=SimpleNamespace(path="/api/tasks"),
            method="GET",
            headers={},
            query_params={"user_id": "12"},
            state=SimpleNamespace(),
        )
        response = asyncio.run(main.require_access_token(request, next_handler))
        self.assertEqual(response.status_code, 401)

        with patch.dict(os.environ, {"JWT_SECRET": "test-secret-with-at-least-32-bytes-for-auth"}):
            token, _ = create_access_token(12)
            request.headers = {"authorization": f"Bearer {token}"}
            request.query_params = {"user_id": "13"}
            response = asyncio.run(main.require_access_token(request, next_handler))
            self.assertEqual(response.status_code, 403)

            request.query_params = {"user_id": "12"}
            self.assertEqual(
                asyncio.run(main.require_access_token(request, next_handler)),
                "next",
            )

    def test_public_profile_reads_do_not_require_a_token(self):
        async def next_handler(_request):
            return "public"

        request = SimpleNamespace(
            url=SimpleNamespace(path="/api/users/12"),
            method="GET",
            headers={},
            query_params={},
            state=SimpleNamespace(),
        )
        self.assertEqual(
            asyncio.run(main.require_access_token(request, next_handler)),
            "public",
        )


if __name__ == "__main__":
    unittest.main()
