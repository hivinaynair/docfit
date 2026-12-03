# Docfit setup

What the owner sets up once, in order. Every variable is listed in `.env.example`.

The app runs on Vercel. It uses:

- **Neon** for the database, Google sign-in (Neon Auth) and file storage (Neon Object Storage);
- **Modal** for turning .docx files into PDFs (LibreOffice);
- **Vercel Workflow** for the long jobs (making, re-making and exporting documents);
- a **Vercel cron** that deletes projects 30 days after they were last used.

---

## 1. Neon project

1. Create a Neon project. For users in India choose **AWS Asia Pacific (Singapore)**, `aws-ap-southeast-1`.
2. Copy the **pooled** connection string. In Vercel this is `DATABASE_URL`.
3. Create the tables from your machine:

   ```bash
   DATABASE_URL="<connection string>" npm run db:migrate
   ```

   Run this again after every release that adds a file under `drizzle/`. To change the schema, edit `src/lib/server/db/schema.ts`, run `npm run db:generate`, and commit the new file in `drizzle/`.

## 2. Sign-in: Neon Auth with Google only

1. In the Neon console, open the project → **Auth** → enable Neon Auth.
2. Turn **off** email and password sign-in. Docfit only offers Google.
3. Copy the **Auth URL**. In Vercel this is `NEON_AUTH_BASE_URL`. It looks like
   `https://ep-xxxx.neonauth.ap-southeast-1.aws.neon.tech/neondb/auth`.
4. Make a cookie secret and save it as `NEON_AUTH_COOKIE_SECRET`:

   ```bash
   openssl rand -base64 32
   ```

5. Create our own Google OAuth client (so the Google screen says "Docfit"):
   1. Google Cloud console → **APIs & Services** → **OAuth consent screen**: app name "Docfit", support email, your domain. Publish it.
   2. **Credentials** → **Create credentials** → **OAuth client ID** → **Web application**.
   3. **Authorised redirect URI**: `{NEON_AUTH_BASE_URL}/callback/google`
      (your Auth URL followed by `/callback/google`).
   4. Copy the client ID and secret into Neon Auth → **Providers** → **Google**.
6. Neon Auth → **Settings** → **Trusted domains**: add the production domain (for example `https://docfit.app`) and, if you test previews, the preview domain. Without this, sign-in fails with **"Invalid origin"**.

Users are stored by Neon Auth in the `neon_auth` schema. Docfit keeps no user, session or account tables of its own; its rows store the Neon Auth user id.

## 3. File storage: Neon Object Storage

Files go straight from the browser to storage through short-lived signed links. The server checks each file's type and size before it signs one. Keys look like `users/{userId}/projects/{projectId}/…`.

1. In the Neon console, open **Storage** and create a bucket named `docfit` (it lives next to the database, in the same region).
2. Create a storage credential with the Neon CLI:

   ```bash
   neon credentials create --scope storage:read --scope storage:write
   ```

3. Map the output to Vercel variables:

   | Neon output | Vercel variable |
   | --- | --- |
   | `token_id` | `S3_ACCESS_KEY_ID` |
   | `s3_secret_access_key` | `S3_SECRET_ACCESS_KEY` |
   | the bucket's S3 endpoint (Storage tab, or `AWS_ENDPOINT_URL_S3` from `neon env pull --service object-storage`) | `S3_ENDPOINT` |
   | the region, one of `aws-us-east-1`, `aws-us-east-2`, `aws-eu-central-1`, `aws-ap-southeast-1` | `S3_REGION` |

   Also set `S3_BUCKET=docfit` and `S3_FORCE_PATH_STYLE=true`.

4. **CORS.** Buckets created in the Neon console come with a default CORS rule that allows browser uploads and downloads. A bucket created through the S3 API (`CreateBucket`) has none: add one with `PutBucketCors` that allows `PUT` and `GET` from your domains with the `Content-Type` header (the R2 example below has the same shape).

### Alternative: Cloudflare R2

1. Cloudflare → **R2** → create a bucket `docfit` (location hint: Asia-Pacific).
2. **Manage R2 API tokens** → create a token with **Object Read & Write** on that bucket.
3. Set `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET=docfit`, `S3_FORCE_PATH_STYLE=true`.
4. Bucket → **Settings** → **CORS policy**:

   ```json
   [
     {
       "AllowedOrigins": ["https://docfit.app", "https://*.vercel.app"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

The same S3 driver is used for both (path-style URLs, SigV4 signing).

## 4. Rendering: the Modal service

`render-service/` is a small Modal app. One request converts a batch of .docx files with a single LibreOffice run and returns the PDFs and their page counts. It has Noto fonts (including Devanagari for Marathi and Hindi) and metric-compatible Arial, Times New Roman, Calibri and Cambria.

**No shared password.** Each Vercel function has a short-lived OIDC token signed by Vercel. The app sends it as `Authorization: Bearer <token>`, and the service checks it against Vercel's public keys (`https://oidc.vercel.com/vinaynair-projects/.well-known/jwks`). It accepts only tokens with:

- issuer `https://oidc.vercel.com/vinaynair-projects`;
- audience `https://vercel.com/vinaynair-projects`;
- a subject `owner:vinaynair-projects:project:docfit:environment:production` or `…:environment:preview`;
- an expiry that hasn't passed.

Anything else gets 401. The team slug and project name are plain settings at the top of `render-service/auth.py`; change them there if the Vercel team or project is renamed.

### One-time setup

1. Create a Modal account (the **Starter** plan is enough).
2. Modal → **Settings** → **API tokens** → create a token. Add it to the GitHub repo as two **Actions secrets**: `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`.
3. In Vercel, project **docfit** → **Settings** → **Security** → **Secure backend access with OIDC federation**: make sure it's **enabled** and the issuer mode is **Team**.

### Deploying

GitHub Actions deploys the service (`.github/workflows/deploy-render.yml`). It runs on every push to `main` that changes `render-service/`, and on demand: **Actions** → **Deploy render service** → **Run workflow**. (The Modal CLI can't run from the coding sandbox, so deploys go through Actions.)

The job prints the endpoint URL at the end, and in the run summary. It has this shape:

```
https://<modal-workspace>--docfit-render-convert.modal.run
```

4. Set that URL as `RENDER_URL` in Vercel for **Production** and **Preview**, then redeploy the app.

To deploy by hand from a normal machine instead: `pip install modal`, `modal token new`, `modal deploy render-service/app.py`.

### Checking it locally

```bash
pip install pyjwt[crypto] pypdf     # LibreOffice must be installed too
npm run render:test                 # OIDC checks with a test key + one-call batch conversion
```

When `RENDER_URL` is empty (local development), the app runs `soffice` on your machine instead.

## 5. Vercel

1. Project **docfit** (team `vinaynair-projects`), linked to the GitHub repo.
2. **Environment variables** (Production and Preview):

   | Variable | Where it comes from |
   | --- | --- |
   | `DATABASE_URL` | step 1 |
   | `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | step 2 |
   | `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET`, `S3_FORCE_PATH_STYLE` | step 3 |
   | `RENDER_URL` | step 4 |
   | `CRON_SECRET` | `openssl rand -hex 32` |
   | `DOCFIT_AI_MODEL`, `DOCFIT_AI_FALLBACK_MODEL` | the engine's models (AI Gateway uses Vercel's OIDC on Vercel, so no key is needed there) |

   Optional: `DOCFIT_FREE_EXPORTS_PER_MONTH` (default 20). Never set `DOCFIT_FAKE_AUTH` on Vercel: the build refuses to run with it.

3. **Functions**: keep **Fluid compute** on (the default). Long steps run inside Vercel Workflow, and each API route sets its own `maxDuration`.
4. **Cron**: `vercel.json` schedules `GET /api/cron/retention` daily at 03:17 UTC. Vercel sends `Authorization: Bearer $CRON_SECRET`; other callers get 401. Each run deletes projects not opened for 30 days (rows and stored files, up to 500 per run) and old job records.
5. Deploy. `npm run build` also fails if any test-only sign-in code reaches the build output.

## 6. Local development

```bash
cp .env.example .env.local      # fill DATABASE_URL; leave S3_* and RENDER_URL empty
npm install                     # also copies the pdf.js worker to public/pdfjs
npm run db:migrate
npm run dev
```

- Files are stored under `.data/storage`, and LibreOffice on your machine renders PDFs.
- Workflow jobs use Workflow's local world (state under `.workflow-data/`).
- Sign-in needs the Neon Auth variables, with `http://localhost:3000` in Neon Auth's trusted domains.
- **Tests only:** with `DOCFIT_FAKE_AUTH=1` (and never in production), a cookie `docfit_fake_user=<id>|<name>|<email>` signs you in as that user. This exists for automated tests, and it is off unless both conditions hold.
