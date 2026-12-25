<p align="center">
  <img src="src-tauri/app-icon.png" width="96" height="96" alt="Boilerplate app icon" />
</p>

<h1 align="center">Boilerplate</h1>

<p align="center">
  A reusable desktop application starter: <strong>Tauri v2 + Rust</strong>, <strong>React 19 + Vite 8 + TypeScript 7</strong>, and <strong>Django 5.2.20 REST/WebSockets</strong> with PostgreSQL and Redis.
</p>

---

## What is included

- **Desktop shell**: Tauri v2 frameless window, branded splashscreen, custom title bar with platform-aware window controls, theme-aware clock, profile menu and sidebar.
- **Frontend**: React 19, Vite 8, TypeScript 7, Tailwind CSS v4, shadcn/ui, TanStack Router file-based routes, Sonner toasts, brand design tokens with light/dark/system themes.
- **Backend**: Django 5.2.20 + DRF + SimpleJWT + Channels + uvicorn ASGI, layered apps (`models/`, `selectors/`, `services/`, `serializers/`, `views/`), PostgreSQL, Redis cache and channel layer.
- **Authentication**: email/password login, device-bound OTP verification, device-bound JWT access/refresh tokens, secure OS keyring storage, automatic refresh in Rust, 3-step device-bound password recovery.
- **Security & realtime**: failed-attempt auto-blocking, blocklist management, live `/ws/security/` WebSocket channel for block events and permission updates, Redis-backed rate limiting.
- **Management UI**: Users list + profile (sessions, audit/error summaries), Permissions groups/members/permissions, Blocked Devices, Audit Logs, Error Logs.
- **Least-privilege authorization**: every API route and UI action is permission-gated via Django model/custom permissions and `PermissionGate`/`RequirePermission`; superusers do not bypass API permissions.

---

## Design system

Real brand guide sheets from the project design system:

![Boilerplate brand system — logo, color and mark rules](docs/assets/design-system-brand.jpg)

![Boilerplate typography, components, layout and design tokens](docs/assets/design-system-typography.jpg)

### Brand palette

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Background | `#EEF1F3` | `#10171F` | App canvas |
| Card / surface | `#FFFFFF` | `#17212B` | Cards, panels, surfaces |
| Foreground / ink | `#17212B` | `#EEF1F3` | Primary text |
| Muted | `#E4EAEE` | `#1B2530` | Subtle surfaces |
| Muted foreground | `#526170` | `#A7B4C0` | Secondary text |
| Primary | `#1F6F54` | `#3FAE82` | Actions, focus, success |
| Primary foreground | `#FFFFFF` | `#10171F` | Text on primary |
| Accent / amber | `#F2B632` | `#F2B632` | Highlights, warnings |
| Destructive | `#B4481F` | `#F08A5D` | Danger actions / errors |
| Border | `#D7DFE5` | `#283644` | Dividers and outlines |
| Ring | `#1F6F54` | `#F2B632` | Focus rings |
| Sidebar | `#FFFFFF` | `#17212B` | Sidebar surface |
| Sidebar accent | `#EEF1F3` | `#1E2A36` | Hover / active group surface |

**Brand mark bright layers:** amber `#F2B632` (Tauri), orange `#E0672F` (Rust), green `#3FAE82` (Django). Use the darker primary `#1F6F54` and oxide `#B4481F` for text/buttons on light surfaces.

### Typography

| Role | Family | Weights / sizes |
| --- | --- | --- |
| Headings | **Space Grotesk** | 500 / 700 · 48 / 32 / 24 / 20 px, line-height 1.2 |
| Body & UI | **IBM Plex Sans** | 400 / 600 · 16 px body, 14 px small, line-height 1.5 |
| Code, logs, terminal | **JetBrains Mono** | 400 · 14 px, line-height 1.6 |

Fonts are bundled locally via `@fontsource` and mapped in `src/index.css` to `--font-heading`, `--font-sans`, and `--font-mono`.

### Shape, spacing & iconography

- **Spacing scale:** 8 px steps — 8, 16, 24, 32, 64, 240 px.
- **Radius:** 8 px controls, 12 px cards, 16 px panels; compact controls use 6–10 px radii.
- **Icons:** Lucide, 24 px grid, 1.75 px stroke, 44 px minimum touch targets.
- **Layout:** 8 px sidebar base with fluid content and desktop-first responsive grids.
- **Accessibility:** text contrast ≥ 4.5:1; amber surfaces always use ink text, never white; never pair status color alone — always include label/text.
- **Mark usage:** keep ¼ mark-width clear space on all sides; minimum 32 px; below that drop the rivets. Do not recolor, reorder, rotate, stretch, or add shadows/busy backgrounds.

### Design tokens in code

The single source of truth is [`src/index.css`](src/index.css). Tokens are CSS variables mapped into Tailwind v4 via `@theme inline`:

```css
/* src/index.css — actual light tokens */
:root {
  --background: #eef1f3;
  --foreground: #17212b;
  --card: #ffffff;
  --card-foreground: #17212b;
  --primary: #1f6f54;
  --primary-foreground: #ffffff;
  --muted: #e4eaee;
  --muted-foreground: #526170;
  --accent: #f2b632;
  --destructive: #b4481f;
  --border: #d7dfe5;
  --ring: #1f6f54;
  --radius: 0.375rem;
  --sidebar: #ffffff;
  --sidebar-foreground: #17212b;
  --sidebar-primary: #1f6f54;
  --sidebar-accent: #eef1f3;
}

.dark {
  --background: #10171f;
  --foreground: #eef1f3;
  --card: #17212b;
  --primary: #3fae82;
  --primary-foreground: #10171f;
  --muted: #1b2530;
  --muted-foreground: #a7b4c0;
  --destructive: #f08a5d;
  --border: #283644;
  --ring: #f2b632;
  --sidebar: #17212b;
  --sidebar-accent: #1e2a36;
}
```

Theme preference (`light` / `dark` / `system`) lives in [`src/lib/theme.ts`](src/lib/theme.ts), persists to `boilerplate-theme` in `localStorage`, and is applied before paint by the inline script in [`index.html`](index.html). The title bar exposes the theme switch next to the account avatar; the login screens use `ThemeToggle`.

Example component usage with semantic Tailwind tokens:

```tsx
<Button className="h-9 gap-1.5 rounded-[8px] text-xs">
  Save changes
</Button>

<Badge
  variant="outline"
  className="border-primary/30 bg-primary/10 text-primary"
>
  Active
</Badge>
```

Brand mark implementation: [`src/components/brand/logo.tsx`](src/components/brand/logo.tsx) (`BrandMark`, `BrandLockup`).

---

## Permission model & custom permissions

Authorization is enforced in **both** layers — hiding UI is never the only protection:

- **Backend**: `DjangoModelPermissionsWithView` maps HTTP methods to Django model permissions (`view` / `add` / `change` / `delete`); custom actions use `HasDjangoPermission("app.codename")`. Effective permissions come **only** from explicit user/group assignments — `is_superuser` does not bypass API authorization.
- **Frontend**: `RealtimeProvider` holds the live permission snapshot from `/api/v1/permissions/me/` and exposes `hasPermission`, `hasAnyPermission`, and `hasAllPermissions`. `PermissionGate` and `RequirePermission` in [`src/components/permission-gate.tsx`](src/components/permission-gate.tsx) hide actions and guard routes.
- **Live updates**: `/ws/security/` pushes `permissions.updated` events when groups, membership, or permissions change; the title bar/sidebar/routes react immediately without reloading.

Custom permissions declared in Django `Meta.permissions` and created by migrations:

| Permission | Purpose |
| --- | --- |
| `users.block_user` | Block / unblock user accounts |
| `users.change_user_password` | Change a user's password (requires old password) |
| `users.reset_user_password` | Generate and deliver a random reset password |
| `security.block_user` | Block / unblock users from the blocklist |
| `security.block_device` | Block / unblock devices and profile sessions |
| `security.block_ip` | Block / unblock IP addresses |

Permission constants for the frontend live in [`src/lib/permissions.ts`](src/lib/permissions.ts). Use `PermissionGate permission={PERMISSIONS.users.create}` around actions and `RequirePermission` around route pages; add custom keys there so both layers stay in sync.

---

## Stack

| Layer | Technology |
| --- | --- |
| Desktop shell & commands | Tauri v2 (`tauri 2.13.1`), Rust 1.92+ (edition 2024) |
| Frontend | React 19.3, Vite 8.4, TypeScript 7.1, Tailwind CSS 4.3, shadcn/ui (`radix-nova`), TanStack Router, Lucide, Sonner |
| Backend | Django 5.2.20 (pinned), Django REST Framework 3.18, SimpleJWT 5.5, Channels 4.3, uvicorn 0.58, Python 3.14, `uv` |
| Data & realtime | PostgreSQL (psycopg 3), Redis (`redis>=7.4,<8`, Channels Redis 4.3) |
| Testing & quality | pytest-django, Ruff, oxlint, `tsc`, Cargo fmt/clippy/test |
| Package managers | Bun (frontend), uv (backend), Cargo (Rust) |

---

## Quick start

### Prerequisites

- Python 3.14+ and [`uv`](https://docs.astral.sh/uv/)
- Bun
- Rust 1.92+ and Tauri v2 system prerequisites
- PostgreSQL and Redis running locally

### 1. Configure the backend

```bash
cd backend
cp .env.example .env
# Edit .env: POSTGRES_*, REDIS_URL, DJANGO_SECRET_KEY, email/WhatsApp delivery settings
uv sync
uv run python manage.py migrate
uv run python manage.py sync_permissions   # optional: seed factory groups
```

### 2. Run everything

From the repository root:

```bash
bun install
make dev
```

`make dev` starts Django on `127.0.0.1:8000` (uvicorn ASGI with reload) and launches `bun run tauri dev` with prefixed `[django]` / `[tauri]` logs. Other commands:

```bash
make run           # backend only: uvicorn on 127.0.0.1:8000
make collectstatic # Django collectstatic
cd backend && uv run python manage.py rotate_logs  # prune rotated logs
```

### Useful commands

```bash
# Frontend
bun run typecheck
bun run build
bun run lint
bun run tauri:dev
bun run tauri:build

# Backend (from backend/)
uv run ruff check .
uv run ruff format --check .
uv run pytest
uv run python manage.py makemigrations --check --dry-run

# Rust (from src-tauri/)
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --lib
```

---

## Project layout

```text
.
├── src/                     # React frontend (file-based TanStack Router)
│   ├── apps/                # Self-contained feature apps (auth, users, management, realtime, dashboard, blocked)
│   ├── components/          # Shared UI, brand mark, permission gate, layout, confirm dialog
│   ├── layouts/             # AppLayout (title/header/sidebar) and AuthLayout
│   ├── lib/                 # theme, permissions, api-client, date, platform, permissions constants
│   └── routes/              # File-based routes (_auth, _app)
├── src-tauri/               # Rust Tauri v2 shell
│   ├── src/api/             # Centralized HTTP client, envelope decoding, uploads
│   ├── src/auth/            # Keyring token store, JWT refresh, AuthSession
│   ├── src/commands/        # Feature folders: auth/, users/, permissions/, blocklist/, audit/, system/, bootstrap/, realtime/
│   ├── src/realtime.rs      # Background WebSocket client
│   └── src/device.rs        # Device fingerprint (IP/MAC/OS/app version)
├── backend/                 # Django 5.2.20 REST + ASGI backend
│   ├── config/              # settings/{base,dev,prod}.py, asgi.py, routing.py, api/v1/urls.py
│   ├── common/              # BaseModel, responses, pagination, cache, rate limits, notifications
│   └── apps/                # auth, users, security, audit, permissions
├── docs/                    # Agent handbooks and design assets
├── scripts/dev.sh           # Combined Django + Tauri dev runner
├── public/                  # Favicon and static assets
└── splashscreen.html        # Branded boot window
```

Feature folders under `src-tauri/src/commands/` group commands into small files (e.g. `users/{read,write,block,password,sessions,types,common}.rs`, `permissions/{groups,members,group_permissions,catalog}.rs`, `auth/{login,session,password_reset,types}.rs`). Tauri exposes command names by function name, so frontend `invoke` calls remain stable.

---

## API & backend conventions

- All API routes are versioned under `/api/v1/`; only `/api/health/` is unversioned.
- Response envelope everywhere:
  - Success: `{"error": false, "Message": "Success", "data": ...}`
  - Error: `{"error": true, "Message": "...", "data": []}`
- List endpoints return paginated `{"count": N, "results": [...]}` (`page`, `page_size`; default 10, max 100; invalid/out-of-range page falls back to page 1).
- Every domain app follows `models/ selectors/ services/ serializers/ views/` (+ `tests/`); services own business rules and transactions, views are thin.
- Redis is used **only** for caching (including API response cache) and the Channels layer; PostgreSQL is the primary database.
- Rate limiting is centralized in `common/rate_limit/`: global per-IP/device policies plus scoped endpoint policies in `common/rate_limit/scopes.py`.
- Authentication endpoints are public by design: `/api/v1/auth/{login,otp/verify,token/refresh,password-reset/request,password-reset/verify,password-reset/confirm,session/status}/`. Everything else requires `Authorization: Bearer <access>` + `X-Device-Id`.
- JWT tokens live only in the OS keyring; the webview receives sanitized session metadata only.

### Key environment variables

| Variable | Purpose |
| --- | --- |
| `DJANGO_SETTINGS_MODULE` | `config.settings.dev` locally / `config.settings.prod` packaged |
| `DJANGO_SECRET_KEY` | Django/JWT signing key |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_HOST` / `POSTGRES_PORT` | PostgreSQL connection |
| `REDIS_URL` | Redis cache + Channels URL (`redis://127.0.0.1:6379/0`) |
| `OTP_DELIVERY_CHANNEL` / `PASSWORD_RESET_DELIVERY_CHANNEL` | `email` or `whatsapp` (defaults to `OTP_DELIVERY_CHANNEL`) |
| `WHATSAPP_API_URL` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` | WhatsApp Cloud API delivery |
| `DJANGO_EMAIL_BACKEND` / `DEFAULT_FROM_EMAIL` / `EMAIL_*` | SMTP/console email delivery |
| `RATE_LIMIT_GLOBAL_IP` / `RATE_LIMIT_GLOBAL_DEVICE` | Global rate limits (e.g. `300/min`, `120/min`) |
| `OTP_EXPIRY_MINUTES` / `OTP_MAX_ATTEMPTS` / `OTP_COOLDOWN_*` | OTP policy |
| `REDIS_CHANNEL_SOCKET_TIMEOUT_SECONDS` | Channels socket timeout (default 15s; `brpop_timeout=2s`) |

See [`backend/.env.example`](backend/.env.example) for the full list.

---

## Documentation

- [`AGENTS.md`](AGENTS.md) — repo-wide working rules, architecture, feature status and conventions.
- [`docs/agents/django-backend.md`](docs/agents/django-backend.md) — backend API, permissions, auth, realtime, logging and settings reference.
- [`docs/agents/tauri-rust.md`](docs/agents/tauri-rust.md) — Tauri/Rust conventions, commands, security, realtime client and packaging notes.
- [`.agents/skills/django-backend/SKILL.md`](.agents/skills/django-backend/SKILL.md) — operational Django backend checklist and pitfalls.
- [`.agents/skills/tauri-rust/SKILL.md`](.agents/skills/tauri-rust/SKILL.md) — Tauri v2/Rust patterns and references.

### Notes for contributors

- Keep `Django==5.2.20` pinned; do not upgrade to Django 6.x.
- Keep Redis client pinned to `>=7.4,<8` (redis-py 8 had blocking `BZPOPMIN` timeout races causing WebSocket `TimeoutError`).
- Add new UI actions behind `PermissionGate` / `RequirePermission` and mirror the permission on the backend view/action; add custom permissions in model `Meta.permissions` + migration when model permissions don't fit.
- Tokens, OTPs, and reset passwords are never persisted in web storage or logged.
- PostgreSQL and Redis are required; there is no SQLite or in-memory cache fallback.
