# Go2GST

AI-powered GST compliance app for Indian businesses. Scan bills, auto-extract data, track ITC, generate GSTR-1/3B.

## Architecture

```
User → Scan Bill → 4-Stage AI Pipeline → Correction Rules → Save to DB
                   ├─ Stage 1: Classify (doc type)
                   ├─ Stage 2: Extract (LLM structured output)
                   ├─ Stage 3: Validate (GSTIN, math, tax consistency)
                   └─ Stage 4: Decide (ITC eligibility, supply type)
```

## Deploy to Railway

### 1. Create Railway Project
- Go to [railway.app](https://railway.app)
- New Project → Deploy from GitHub repo

### 2. Add PostgreSQL
- Click "+ New" → Database → PostgreSQL
- Railway auto-sets `DATABASE_URL`

### 3. Set Environment Variables

| Variable | Where to get it |
|----------|----------------|
| `GROQ_API_KEY` | [console.groq.com](https://console.groq.com) (free) |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Console → Project Settings → Web App |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Same |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Same |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Same |
| `FIREBASE_PROJECT_ID` | Firebase Console → Service Accounts |
| `FIREBASE_CLIENT_EMAIL` | Same (from JSON key file) |
| `FIREBASE_PRIVATE_KEY` | Same (from JSON key file, keep `\n` escapes) |
| `NEXT_PUBLIC_APP_URL` | Your Railway domain (e.g. `https://go2gst.up.railway.app`) |

### 4. Deploy
Railway auto-detects the Dockerfile and deploys. Migrations run automatically on startup.

## Local Development

```bash
# Install
npm install

# Set up .env (copy from .env.example)
cp .env.example .env

# Run migrations
npx prisma migrate dev

# Start dev server
npm run dev
```

## Key Features

- **Phone OTP Login** via Firebase Auth
- **Multi-stage AI extraction** (Groq/Llama) with validation
- **Correction Rule Engine** — CA can teach the system new rules without code changes
- **Eval Framework** — track extraction accuracy over time
- **Auto vendor tracking** — vendors auto-created from scanned bills
- **GSTR-1/3B generation** — export-ready JSON
- **Multi-user** — org-based data isolation with role-based access (Client/CA/Admin)

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/extract` | POST | Upload + extract + save bill |
| `/api/transactions` | GET | List bills with pagination |
| `/api/vendors` | GET | List vendors |
| `/api/settings` | GET/PUT | Org profile |
| `/api/rules` | GET/POST/DELETE | Correction rules (CA only) |
| `/api/eval` | GET/POST | Run eval / save ground truth |
| `/api/gstr1` | POST | Generate GSTR-1 |
| `/api/gstr3b` | POST | Generate GSTR-3B |
| `/api/auth/session` | POST | Login |
| `/api/auth/logout` | POST | Logout |
