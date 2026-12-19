# SkillForge AI: External Configuration Guide

This guide is the single ordered checklist for connecting the code to real services. Complete it with a **development** project and non-sensitive sample documents first. The application code and fake-backed tests are local evidence only; the product is not verified end-to-end until the final checks in Step 10 pass.

Never send credentials in chat, commit them, or place backend secrets in a `VITE_*` variable. Keep the existing Vercel Authentication protection enabled.

## 1. Create a Supabase project

1. Sign in to Supabase and create a new project in a region near the backend host.
2. Save the database password in a password manager. Do not use a production project for first-time testing.
3. In the project dashboard, note the Project URL, public anon key, service-role key, and the project's JWKS URL. Keep the service-role key private; it is for the API and worker only.
4. Set the project name and region so you can distinguish this development environment from production.

The free plan is suitable for initial testing, subject to current database, storage, egress, and inactivity limits. Check the current Supabase plan page before relying on it for ongoing service.

## 2. Obtain the database connection string

1. Open the Supabase project’s Database settings and choose a connection string supported by the backend host. Prefer the **session pooler** connection for a long-lived API/worker if direct connections are unavailable.
2. Use the PostgreSQL URI, not the `psql` command wrapper. URL-encode special characters in the database password.
3. The backend accepts `postgresql://` and maps it to its async PostgreSQL driver. It requires TLS when connecting to Supabase.
4. Store the finished value as `DATABASE_URL` in the backend host’s secret settings. Do not add it to the frontend or a committed file.

## 3. Apply migrations 0001, 0002, and 0003 in order

Use the Supabase **SQL Editor** in the development project. Open each migration file, run its full contents, and wait for the successful result before proceeding to the next:

1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_document_intelligence.sql`
3. `supabase/migrations/0003_private_storage_policies.sql`

These migrations create the application schema, `pgvector`, owner-scoped row security, backend-only quiz answers and worker state, document-intelligence tables, the private bucket, and its owner-folder policy. They have been parsed and checked statically in this checkout, but have **not** been applied to a live PostgreSQL database here. Stop if the SQL editor reports an error; do not skip or reorder migrations.

Do not run these on a database containing user data without first reviewing and backing up that environment. No destructive production migration is part of this guide.

## 4. Confirm private Storage

Migration 0003 creates the `study-materials` bucket as private, allows PDF/PPTX/DOCX MIME types, and limits individual files to 25 MiB. In Supabase Storage, confirm the bucket exists and its **public** setting is off. Do not create a public bucket or public object URL. The API uses its service-role credential only after checking document ownership; browser access goes through authenticated API routes.

## 5. Configure Supabase Auth

1. In Supabase Authentication settings, enable email/password sign-in and email confirmation.
2. Set the Site URL to the local frontend origin used during development, such as `http://127.0.0.1:5173`.
3. Add both local origins that you use to the allowed redirect list: `http://127.0.0.1:5173/**` and `http://localhost:5173/**`.
4. After Vercel supplies the protected app’s real origin, add that origin and its recovery route to Supabase’s allowed redirects. Enter it directly in the Supabase dashboard; do not put a temporary deployment URL in the repository.
5. For backend JWT verification, use the project’s JWKS endpoint as `SUPABASE_JWKS_URL`. If the project uses a legacy symmetric signing key instead, configure `SUPABASE_JWT_SECRET` only in the backend host.
6. Supabase’s default email sender may be rate-limited. If confirmation or recovery emails do not arrive, check Supabase Auth logs and email limits; a custom SMTP provider may have its own cost.

## 6. Choose and configure one AI provider

Choose Gemini or OpenAI. Start with one provider and add a fallback only if you have separately configured and budgeted for it.

- For Gemini, obtain an API key from Google AI Studio and configure `AI_DEFAULT_PROVIDER=gemini`, `AI_EMBEDDING_PROVIDER=gemini`, and `GEMINI_API_KEY`.
- For OpenAI, obtain an API key from the OpenAI platform and configure `AI_DEFAULT_PROVIDER=openai`, `AI_EMBEDDING_PROVIDER=openai`, and `OPENAI_API_KEY`.
- Keep `AI_EMBEDDING_DIMENSIONS=1536` to match the database vector columns. When using OpenAI, select the 1536-dimension small embedding model configured by the backend.
- Configure the same provider key in both the API and worker secret settings. The tutor and generation endpoints run in the API; embeddings and document processing run in the worker.

Gemini may offer free usage for some models and regions, but availability, rate limits, and terms can change. OpenAI API usage is generally billed by usage. Check the provider’s current pricing and set any available account budget limits before making real requests. The application’s usage estimates are not a billing guarantee.

## 7. Host the FastAPI backend

The repository includes `render.yaml` and `backend/Dockerfile`. To configure the API without creating it from this workspace:

1. In Render, connect the existing GitHub repository and review the Blueprint before applying it.
2. The Blueprint defines a free web service for the API. A free service may sleep while idle and can have cold-start delays; verify current limits.
3. Add the backend secrets from the table below in the host’s secret/environment settings. The Blueprint marks secret values as unsynchronized so they must be entered securely.
4. Set `CORS_ORIGINS` to exact origins only: the local origin while developing and the protected production frontend origin after it is known. Do not use `*`.
5. The configured readiness route is `/api/v1/health/ready`. It should return HTTP 200 only after the database is reachable.

| Variable | Value / purpose |
|---|---|
| `APP_ENV` | `production` |
| `STORE_BACKEND` | `postgres` |
| `DB_ENFORCE_RLS_ROLE` | `true` |
| `DATABASE_URL` | Supabase PostgreSQL URI from Step 2 |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_ANON_KEY` | Supabase public anon key; backend also needs it for provider diagnostics |
| `SUPABASE_SERVICE_ROLE_KEY` | Private service-role key |
| `SUPABASE_JWKS_URL` | Project JWKS endpoint, unless using the legacy secret instead |
| `SUPABASE_STORAGE_BUCKET` | `study-materials` |
| `CORS_ORIGINS` | Comma-separated exact frontend origins |
| `AI_DEFAULT_PROVIDER`, `AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_DIMENSIONS` | Values selected in Step 6 |
| `GEMINI_API_KEY` or `OPENAI_API_KEY` | The selected provider key; backend secret only |

## 8. Host the long-running document worker

The Blueprint also defines a separate Render worker using `backend/Dockerfile`. It polls for document jobs and updates worker heartbeats. The worker is configured on Render’s **Starter** plan because the Blueprint uses a continuously running worker; that is a paid recurring resource. Do not create or start that resource until you have reviewed the current price and explicitly approved the charge. A continuously available worker is not reliably covered by the free web-service plan.

Before starting a worker, confirm it receives the same database, Supabase Storage, and AI settings as the API. Keep at most one worker during initial testing; scale only after checking job leasing and provider quotas. The API’s authenticated diagnostics endpoint reports the last worker heartbeat.

The container runs as a non-root application user. Docker image build and hosted startup still need verification in an environment with a Docker engine and configured services.

## 9. Configure the Vercel frontend without changing protection

Keep the existing Vercel Authentication setting enabled. In Vercel’s Environment Variables settings, set these values for the intended deployment environments:

| Variable | Value |
|---|---|
| `VITE_API_BASE_URL` | The API origin plus `/api/v1` |
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon key |

These are the only Supabase values that belong in the browser build. Never add the service-role key, database password, JWT signing secret, or AI key to Vercel’s `VITE_*` settings. After Vercel assigns the protected app’s origin, add it to Supabase’s allowed Auth redirects and the backend’s exact CORS allowlist. Do not expose a temporary preview or protected URL in public repository metadata or documentation.

## 10. Run the final end-to-end and security checks

Use two dedicated test accounts and non-sensitive sample PDFs, PPTX, and DOCX files. Avoid production user data.

1. Confirm `/api/v1/health` and `/api/v1/health/ready` return 200. Sign in and confirm the protected diagnostics endpoint requires a valid bearer token.
2. Register both users, confirm their email, sign in, sign out, sign in again, and complete password recovery with each account.
3. As User A, create a subject and upload a real PDF. Verify the actual bytes are stored privately, a database record and processing job exist, the worker heartbeat advances, and the document reaches `completed` only after processing.
4. Open the PDF reader, move pages, search text, zoom, select a passage, and download the original. Verify source citations open the cited page.
5. Generate a summary, keywords, glossary, study guide, and flashcards; ask a grounded document question; refresh and confirm saved results remain.
6. Stream a tutor reply, cancel one request, retry, continue a multi-turn session, and confirm completed messages persist after refresh and sign-in.
7. Generate a quiz, answer it, submit once, review grading and explanations, confirm mastery and weaknesses update, create and complete a revision task, then verify Dashboard and Analytics reflect the recorded data.
8. As User B, verify User A’s document IDs, downloads, tutor sessions, quiz attempts, answer keys, revision data, and saved intelligence cannot be read or changed. Confirm quiz answer keys are absent before submission.
9. Exercise invalid/empty/oversize uploads, a network interruption, a processing failure and retry, an AI-provider error, and an expired session. Confirm each message is actionable and no failed result is presented as successful.
10. Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `pytest -q`, `ruff check app tests`, and `pip-audit -r requirements.txt`; then check desktop and mobile browser layouts and browser console/network errors.

Until these checks pass with real services, keep the application status as **not verified end-to-end**.

## Cost and free-tier limits

- Supabase’s free resources have database, Storage, egress, email, and inactivity limits; a project may pause after inactivity. Check current plan terms and backup needs.
- Render’s free web service can sleep and produce cold starts. The separate always-on worker in this Blueprint is paid and incurs a recurring charge. Do not create it without approval.
- Vercel’s free plan and protected-access features depend on the account and current plan. Preserve the existing protection; do not change plans or disable protection to make a deployment public.
- Gemini free quotas are conditional and can change. OpenAI API calls can incur usage charges. Test with a small request and monitor provider usage.
- Custom domains, external email delivery, higher limits, and production uptime may add charges. No service or paid resource has been created by this configuration guide.
