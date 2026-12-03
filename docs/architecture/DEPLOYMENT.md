# SCAMMAZE deployment

> **Last reviewed:** 3 Dec 2026 · Status labels as defined in [OVERVIEW.md](OVERVIEW.md#1-status-legend).
>
> The game client is deployed on Cloudflare Workers Static Assets (section 1), and the owner has
> connected `scammaze.fun` through Cloudflare. GitHub Pages custom-domain DNS verification and
> TLS issuance were still in progress in the owner's 3 Dec 2026 screenshot. No AWS resources exist
> for SCAMMAZE.

## 1. Current deployment (`IMPLEMENTED`)

| Component | URL / endpoint | How it is deployed | Status |
|---|---|---|---|
| Landing page | <https://scammaze.fun/> (custom domain; DNS/TLS setup pending) | GitHub Actions `.github/workflows/deploy.yml` on every push to `main`; build target `apps/landing/dist` with `VITE_BASE=/` and `VITE_GAME_URL=https://play.scammaze.fun/` | `IMPLEMENTED` (workflow); custom-domain verification `PENDING` |
| Pull request builds | Artifact `landing-dist` on each CI run | `.github/workflows/ci.yml` validates workspace `pnpm typecheck` and `pnpm build` | `IMPLEMENTED` |
| Game client (`apps/game`) | <https://play.scammaze.fun/>; fallback <https://scammaze-game.tee21052005.workers.dev/> | `.github/workflows/deploy-game.yml` builds `apps/game` and deploys the static assets to the existing Production Worker with `cf deploy ./dist` on relevant pushes to `main` | Workflow configured; requires GitHub Actions secrets |
| Backend API | `TBD` | — | `PLANNED` |
| AWS static asset origin (S3/CloudFront) | `TBD` | — | `PLANNED` |

## 2. Environments and configuration

| Environment | Landing URL | Game URL | Status |
|---|---|---|---|
| Local development | `http://localhost:5173` (`pnpm dev:landing`) | `http://localhost:5174` (`pnpm dev:game`) | `IMPLEMENTED` |
| Pull request preview | CI artifact for landing | Not configured | Landing build artifact `IMPLEMENTED`; game preview `PLANNED` |
| Production | <https://scammaze.fun/> (GitHub Pages custom domain; DNS/TLS verification pending) | <https://play.scammaze.fun/> | Landing deployment workflow and Worker custom domain are configured; GitHub Pages HTTPS remains `PENDING` |

The game is a static-assets-only Worker. Pull request CI builds it and runs `cf deploy ./dist
--dry-run`; pushes to `main` that change game code, shared types, the workspace manifests, or the
deployment workflow build and deploy it to the existing Production Worker. Manual runs are also
available with `workflow_dispatch` from `main`. The Worker serves the game from `/`; players use
**New Game** or **Continue** in the game menu.

The deployment workflow requires these repository Actions secrets:

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare token scoped to the SCAMMAZE account and the existing game Worker with deploy/edit access |
| `CLOUDFLARE_ACCOUNT_ID` | Account containing the Worker |

Create the token with the narrowest available Worker Editor scope, and add both values under
**GitHub repository Settings → Secrets and variables → Actions**. Do not put either value in the
repository or in a `VITE_*` variable. The workflow pins Cloudflare CLI `cf` to `1.0.0-rc.7`.

### Environment variables

| Variable | Used by | Purpose | Status |
|---|---|---|---|
| `VITE_BASE` | `apps/landing/vite.config.ts` | Asset base path; `/` for the production custom domain, `/scam-maze/` for project-path CI artifacts (default `/`) | `IMPLEMENTED` |
| `VITE_GAME_URL` | Landing page (`apps/landing/src/config/site.ts`) | Link target for "Enter the game"; production workflow sets `https://play.scammaze.fun/`, local unset shows coming-soon dialog | `IMPLEMENTED` |
| `VITE_LANDING_URL` | Game app (`apps/game/src/features/menu/MainMenuOverlay.tsx`) | Link back to marketing & documentation hub (`http://localhost:5173` in dev) | `IMPLEMENTED` |
| `VITE_API_BASE_URL` | Game client | Backend URL (unset until the planned API has been deployed) | `PROPOSED` |
| `VITE_ASSET_BASE_URL` | Game client | CloudFront base URL for heavy assets | `PROPOSED` |

## 3. Vercel frontend option (not currently used)

The repository is structured as a pnpm monorepo ready for independent Vercel projects:

| Project | Root Directory | Build Command | Output Directory | Notes |
|---|---|---|---|---|
| **SCAMMAZE Landing** | `apps/landing` | `pnpm build` | `dist` | SPA rewrite configured in `apps/landing/vercel.json` |
| **SCAMMAZE Game** | `apps/game` | `pnpm build` | `dist` | SPA rewrite configured in `apps/game/vercel.json` |

Both projects can link to the same GitHub repository without interfering with each other's build
outputs or deployment cycles. Neither application depends on the other's build output. Serving
happens from `/` on each respective domain/hostname. The game URL can stay unset for a local
landing build; the production GitHub Pages workflow supplies the configured Worker URL.
- **Preview deployments** for every pull request; production deploys from `main` only.
- **Environment variables** are set per environment (Preview / Production) in the Vercel project,
  never in the repository.
- **Plan limits:** the Vercel Hobby plan is for
  [personal, non-commercial use](https://vercel.com/docs/plans/hobby) and has usage caps.
  If SCAMMAZE becomes commercial, a paid plan is required. This cost is outside the AWS budget.
- **Migration from GitHub Pages:** `PENDING`. GitHub Pages works today at no cost. Moving the
  landing page is only worthwhile together with the game client split, so both share one
  workflow. Until then, GitHub Pages remains the production landing page.

## 4. Backend on AWS (`PLANNED`, nothing provisioned)

Region: `ap-southeast-1` (Singapore).

### 4.1 API Gateway HTTP API

- Use an **HTTP API**, not a REST API, unless a REST-only feature becomes necessary (for example
  request validation models or usage plans). HTTP APIs are cheaper per request.
- Routes are few and coarse: for example `GET /v1/me`, `PUT /v1/progress`,
  `POST /v1/missions/{id}/complete`, `POST /v1/coach` (optional AI), `GET /v1/health`.
  Route names are `PROPOSED`.
- **Throttling** on every stage and route, to cap abuse and cost.
- **CORS** limited to the frontend origins in `ALLOWED_ORIGINS`.
- JWT authorizer for user routes once authentication is chosen (`PENDING`).

### 4.2 Lambda

- Runtime language `PENDING` (Python with FastAPI/Pydantic per the master plan, or TypeScript).
- Small functions, low memory to start (for example 256–512 MB), short timeouts, Arm
  (Graviton) where the runtime supports it.
- **No VPC** unless the chosen database requires it. A Lambda inside a VPC needs a NAT gateway or
  VPC endpoints to reach the internet (for example an AI provider), and a NAT gateway has an
  hourly charge that would dominate this budget.
- Data access goes through a small storage interface so the database decision does not leak
  into handlers.

### 4.3 IAM (least privilege)

- One execution role per function, scoped to the exact table or bucket and actions it needs.
- No wildcard `*` actions or resources in production policies.
- Deployment credentials are short-lived (for example GitHub OIDC to an AWS role), never long-lived
  access keys in repository secrets, if CI deploys are approved later.

### 4.4 Secrets

- AI provider keys and database credentials live in AWS Systems Manager Parameter Store
  (`SecureString`) or AWS Secrets Manager. Secrets Manager has a monthly charge per secret;
  check pricing before choosing it.
- Never put secrets in Lambda environment variables in plain text in the repository, in logs or in
  the frontend.

### 4.5 Logging and monitoring

- CloudWatch Logs with a **retention of 7–14 days** on every log group (the default is "never
  expire").
- Structured, short log lines (`INFO` in production). **Never log** passwords, OTPs, tokens,
  credentials, request bodies with personal data, or full IP addresses unless required.
- A minimal set of alarms (errors, throttles, unusual invocation counts) instead of dashboards
  with many custom metrics. Tracing (X-Ray) only when debugging a specific problem.
- AWS Budgets alerts and Cost Anomaly Detection; see
  [Cost estimation](../finops/COST_ESTIMATION.md#8-promotional-credits-and-billing-controls).

### 4.6 Infrastructure as code (`PROPOSED`)

Use one infrastructure-as-code tool (for example AWS SAM or AWS CDK) so resources are
reviewable in pull requests and can be deleted in one step. The choice is `PENDING`. **No
infrastructure code should be applied without owner approval.**

## 5. Static assets on S3 and CloudFront (`PLANNED`)

- **S3:** one private bucket, block all public access, served only through CloudFront with
  origin access control. No direct public S3 URLs, so there is no second, uncached egress path.
- **CloudFront:** compression on, long `Cache-Control` for content-hashed files, short for
  manifests (for example the scenario index).
- **Optimization:** the game is a first-person 3D game (owner decision, 8 Nov 2026), so 3D
  models and textures are the main assets: glTF with mesh compression, compressed textures,
  compressed audio, loading per area and per chapter (see
  [OVERVIEW.md](OVERVIEW.md#42-game-client-planned)). Total download size is set after
  prototyping.
- Until the game client exists and assets outgrow the frontend build, assets stay in the
  frontend build and S3/CloudFront are not needed.

## 6. Domain and DNS — owner configured; verification in progress

The owner purchased `scammaze.fun` through Nhân Hòa and delegated its nameservers to Cloudflare.
The Cloudflare zone is active. The `play.scammaze.fun` hostname is attached to the Production game
Worker. GitHub Pages has `scammaze.fun` set as its custom domain, but its DNS check and TLS
certificate were still provisioning in the owner's 3 Dec 2026 screenshot. Do not describe HTTPS
for the landing page as verified until GitHub Pages reports the certificate ready and HTTPS loads.

### 6.1 Current and proposed hostnames

| Component | Hostname | Status |
|---|---|---|
| Landing page | `scammaze.fun` | Configured in GitHub Pages; DNS/TLS verification `PENDING` |
| Game client | `play.scammaze.fun` | Configured on Cloudflare Worker Production |
| Backend API | `TBD` | Not configured; backend is `PLANNED` |
| Static assets | Cloudflare Worker static assets | Included in game deployment; separate hostname not configured |

Use GitHub Pages for the landing page, the Cloudflare Worker custom domain for the game, and
`localhost` in development. Keep API URLs configurable until a backend endpoint exists.

### 6.2 Remaining setup

1. Wait for GitHub Pages to finish DNS verification and TLS certificate provisioning.
2. Enable **Enforce HTTPS** in GitHub Pages once it becomes available, then confirm the landing
   page loads its assets over HTTPS.
3. Update `VITE_API_BASE_URL`, `VITE_ASSET_BASE_URL` and `ALLOWED_ORIGINS` if a backend is
   provisioned later.

Domain purchase and known cost details: [Cost estimation, section 9](../finops/COST_ESTIMATION.md#9-domain-and-dns).

## 7. Deployment safety checklist (before any AWS deployment)

- [ ] Owner approval recorded in the pull request history.
- [ ] Credit terms, expiry and eligible services checked on the AWS Billing console.
- [ ] AWS Budgets alerts and Cost Anomaly Detection configured.
- [ ] Infrastructure defined as code and reviewed in a pull request.
- [ ] Log retention, throttling and least-privilege IAM in place.
- [ ] Database decision recorded (no longer `PENDING`).
- [ ] No VPC/NAT gateway, RDS instance or other always-on resource without a documented cost.
- [ ] Rollback and teardown steps written down.
