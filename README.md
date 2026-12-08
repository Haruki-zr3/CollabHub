# CollabHub

CollabHub uses a React/Vite frontend, a FastAPI backend, and PostgreSQL. New accounts must be created with a verified Google account ending in `@smvdu.ac.in`; users choose a separate user ID and password for later sign-ins. API sessions use signed bearer JWTs that expire after seven days.

## Local setup

1. Copy `.env.example` to `.env`. Set the PostgreSQL connection values, `GOOGLE_CLIENT_ID`, `FRONTEND_ORIGINS` (comma-separated, including your deployed frontend origin), and a fresh `JWT_SECRET`. Generate the secret with:

   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

2. In Google Cloud Console, select or create a project, configure the OAuth consent screen, and create an **OAuth client ID** of type **Web application**. Add `http://localhost:5173` (and your production frontend origin) under **Authorized JavaScript origins**. Google Identity Services uses the popup flow here, so no redirect URI is needed. Copy the client ID to `GOOGLE_CLIENT_ID` in `.env`. Do not create or expose a client secret for this frontend flow.

3. Configure the Vite environment in `frontend/.env.local` (Vite does not read the repository-root `.env`):

   ```dotenv
   VITE_GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
   VITE_API_URL=http://localhost:8000/api
   ```

   This is the public OAuth client ID, not a credential. Never put `JWT_SECRET`, database credentials, or a Google client secret in frontend variables. Use HTTPS for deployed frontend/API origins.

4. Install backend requirements and start FastAPI:

   ```powershell
   cd backend
   python -m pip install -r requirements.txt
   python -m uvicorn main:app --reload
   ```

   On startup, the backend creates or migrates the existing PostgreSQL schema. The migration adds user IDs and Google identity fields, assigns existing accounts a user ID based on the local part of their email (adding a suffix if needed), and clears stored plaintext passwords after preserving password hashes. Existing accounts keep their password hashes.

5. In another terminal, install frontend dependencies and start Vite:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

Use the Google registration button to verify a university account, then complete the user ID, password, and student profile fields. After registration, sign in with the chosen user ID and password; Google is not needed for subsequent sign-ins.
