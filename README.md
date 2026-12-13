# EventPulse — Event Ticket Booking System

A full-stack Event Discovery, Concurrency-Safe Seat Reservation, Razorpay Test Checkout, and QR Digital Ticketing platform built with **Test-Driven Development (TDD)**, modular **SOLID** TypeScript architecture, **Node.js + Express + SQLite** (plus PostgreSQL Prisma schema in `backend/prisma/schema.prisma`), and a responsive **React + TypeScript + Tailwind CSS + Three.js** SPA.

---

## 1. Project Overview & Features

EventPulse supports three distinct role-based workflows:

- **Customer**:
  - Register, log in, or reset forgotten passwords via a 6-digit email verification code (SMTP or localhost sandbox fallback).
  - Discover and filter upcoming events across `Concert`, `Conference`, `Theatre`, `Hall`, and `Sports`.
  - **Theatre events**: Reserve seats inside an interactive **3D Auditorium** (`@react-three/fiber` / Three.js) with **Keyboard Picker** (matching Left, Middle, and Right auditorium blocks with aisle gaps) and automatic 2D cinema-layout fallback when WebGL is unavailable.
  - **Hall, Concert, Conference & Sports events**: Select **VIP**, **Gold**, and **Standard** pass quantities around an open stage layout.
  - Hold seats for 5 minutes atomically, complete Razorpay Test Checkout (UPI, Card, NetBanking, Wallets) with **Single QR** or **Group Pass (1 shared QR)** tickets, or cancel checkout to return to seat selection and adjust your tickets without losing your flow.
  - View digital QR passes and cancel eligible bookings before event start.
- **Administrator**:
  - Create, update, and delete events with `VIP`, `Gold`, and `Standard` capacity splits enforcing per-category limits (`Hall` max `90`, `Theatre` max `200`, `Conference` max `300`, `Concert` max `400`, `Sports` max `400`).
  - Add additional seat inventory and review total bookings, revenue, and ticket sales.
  - Create and remove **Ticket Validator** gate accounts.
- **Ticket Validator**:
  - Rear-camera QR scanning (`jsQR`) verifying signed HMAC-SHA256 QR tokens atomically at the gate (`POST /api/gate/validate`).
  - Enforces the entry window (**valid from 2 hours before event start** until start/completion), rejecting early/next-month scans, duplicate scans, and cancelled/unpaid tickets.
  - Supports **Group Pass partial arrival** (`POST /api/gate/validate/group-admit`), letting arriving group members check in with checkboxes while late members remain waiting on the same pass.

---

## 2. Technology Stack & Database Design

- **Backend**: Node.js, TypeScript, Express, `node:sqlite` (`BEGIN IMMEDIATE` concurrency transactions), `bcryptjs`, `jsonwebtoken`, `qrcode`, `nodemailer`, plus PostgreSQL Prisma schema in `backend/prisma/schema.prisma`.
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Three.js (`@react-three/fiber`, `@react-three/drei`), Framer Motion, Lucide React, and `jsqr`.
- **Testing**: Vitest, Supertest, React Testing Library.

### Database Schema (11 Tables)
1. `users` (`id`, `name`, `email` unique, `password_hash`, `role`: `user` | `admin` | `validator`, `created_at`)
2. `events` (`id`, `event_code` unique, `name`, `venue`, `category`, `date_time`, `ticket_price`, `seats_available`, `total_seats`, `created_at`, `updated_at`)
3. `bookings` (`id`, `user_id`, `event_id`, `tickets`, `total_price` snapshot, `booked_at`, `status`: `pending_payment` | `confirmed` | `cancelled` | `expired`, `ticket_mode`: `individual` | `group`)
4. `event_seats` (`id`, `event_id`, `seat_label`, `tier`: `VIP` | `Gold` | `Standard` | `NULL`, `status`: `AVAILABLE` | `HELD` | `BOOKED`, `booking_id`, `hold_expires_at`, unique `(event_id, seat_label)`)
5. `booking_seats` (`booking_id`, `event_seat_id`)
6. `payments` (`id`, `booking_id`, `razorpay_order_id` unique, `payment_id` unique when present, `refund_id`, `refunded_at`, `amount_paise`, `status`: `CREATED` | `AUTHORIZED` | `CAPTURED` | `FAILED` | `REFUNDED`, `created_at`, `updated_at`)
7. `tickets` (`id`, `booking_id`, `booking_seat_id`, `seat_label`, `pass_type`: `individual` | `group`, `seat_count`, `ticket_code` unique, `qr_token_hash` unique when present, `qr_code_data_url`, `verification_status`: `unverified` | `verified` | `revoked`, `verified_at`, `verified_gate_id`, `verified_by`, `checked_in_at`, `status`: `ACTIVE` | `CANCELLED`, `created_at`)
8. `ticket_seat_checkins` (`id`, `ticket_id`, `seat_label`, `verified_at`, `verified_gate_id`, `verified_by`, unique `(ticket_id, seat_label)`)
9. `idempotency_keys` (`id`, `user_id`, `scope_key`, `idempotency_key`, `method`, `path`, `request_hash`, `status`: `processing` | `completed` | `failed`, `response_status`, `response_body`, `created_at`, `updated_at`, `expires_at`, unique `(scope_key, method, path, idempotency_key)`)
10. `webhook_events` (`id`, `provider`, `event_id`, `event_type`, `payload_hash`, `status`, `created_at`, unique `(provider, event_id)`)
11. `password_reset_codes` (`id`, `user_id`, `email`, `code_hash`, `expires_at`, `used_at`, `attempts`, `created_at`)

### Reliable Transaction Processing & Idempotent API Architecture
- **Centralized `Idempotency-Key` Middleware** (`backend/src/middleware/idempotencyMiddleware.ts`):
  - Computes a canonical SHA-256 request hash (`computeRequestHash`) across sorted JSON keys so key ordering differences still match identical payloads.
  - Claims keys atomically inside `BEGIN IMMEDIATE` database transactions (`SqliteIdempotencyRepository.tryClaim`), returning cached status + sanitized response JSON (`X-Idempotency-Replayed: true`) on retries, `409 Conflict` on payload mismatch or concurrent in-flight execution, and automatic cleanup on `5xx`/interrupted failures.
  - Sensitive fields (`passwordHash`, `razorpaySignature`, secrets) are stripped before storing `response_body`.
- **Webhook & Payment Deduplication**:
  - `PaymentWebhookService` registers incoming Razorpay events (`x-razorpay-event-id` or derived event key) in `webhook_events` before processing `payment.captured` / `payment.failed` via `POST /api/webhooks/razorpay` and `POST /api/payments/webhook`.
  - Partial unique index on `payments.payment_id` prevents duplicate captures across orders, and `POST /api/payments/refund` transitions `CAPTURED` payments to `REFUNDED` idempotently.
- **Fault Tolerance, Recovery & Observability**:
  - Live Razorpay API calls use bounded exponential backoff with jitter (`withRetry`) and `AbortSignal.timeout(8000)`.
  - `RecoveryService` sweeps abandoned `processing` idempotency keys (`recoverStaleProcessingKeys`), releases expired holds (`releaseExpiredSeatHolds`), and reconciles confirmed bookings missing QR tickets (`reconcileConfirmedBookingsWithoutTickets`).
  - `correlationMiddleware` propagates `X-Request-Id` into structured JSON logs (`logger.ts`) and `GET /api/health` verifies database connectivity (`SELECT 1`).

---

## 3. Local Setup & Running Instructions

### Prerequisites
- **Node.js** v22.5+ (required for built-in `node:sqlite`)
- **npm** v10+

### Backend Setup

```bash
cd backend
npm install
cp .env.example .env   # On Windows PowerShell: Copy-Item .env.example .env
npm run dev
```

Runs on `http://localhost:5000` and seeds demo accounts and sample events idempotently on startup:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Customer** | `user@eventtb.com` | `User@123` |
| **Admin** | `admin@eventtb.com` | `Admin@123` |
| **Ticket Validator** | `validator@eventtb.com` | `Validator@123` |

> **Password Reset Email Note**: Leave `SMTP_USER` / `SMTP_PASS` blank in `backend/.env` for localhost sandbox mode (zero external configuration needed), or supply your own SMTP credentials for live email delivery.

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:5173` and proxies `/api` to `http://localhost:5000`.

### Running Tests & Builds

```bash
# Backend unit, integration, concurrency, Razorpay, gate & auth tests
cd backend
npm test
npm run test:coverage
npm run build

# Frontend component tests & production build
cd ../frontend
npm test
npm run build
```

---

## 4. Cloud Deployment (100% Free on Cloudflare Pages + Functions + D1)

Both the React/Three.js frontend and the `/api/*` backend run together on **Cloudflare Pages** with **Pages Functions** backed by **Cloudflare D1** (SQLite) on Cloudflare's Free Tier (`https://event-ticket-booking.pages.dev`):

- **Pages & D1 Config**: [frontend/wrangler.jsonc](./frontend/wrangler.jsonc) (`pages_build_output_dir: "./dist"`, D1 binding `DB`).
- **Pages Function Entrypoint**: [frontend/functions/api/[[path]].ts](./frontend/functions/api/%5B%5Bpath%5D%5D.ts) routing `/api/*` to the Hono + D1 API in [frontend/worker/index.ts](./frontend/worker/index.ts) (Web Crypto PBKDF2/HS256 auth, D1 atomic seat holds & gate validation, and idempotent demo seeding).
- **D1 Migrations**: [frontend/migrations/0001_init.sql](./frontend/migrations/0001_init.sql).

### Deploy via Wrangler CLI

```bash
cd frontend
npx wrangler d1 migrations apply event-ticket-booking-db --remote
npm run deploy
# Set production secrets once (never committed to git):
# npx wrangler pages secret put JWT_SECRET --project-name=event-ticket-booking
# npx wrangler pages secret put RAZORPAY_KEY_SECRET --project-name=event-ticket-booking
# npx wrangler pages secret put RAZORPAY_WEBHOOK_SECRET --project-name=event-ticket-booking
# npx wrangler pages secret put QR_SIGNING_SECRET --project-name=event-ticket-booking
```

> *(Optional)* A Render blueprint ([render.yaml](./render.yaml)) is also preserved if you prefer hosting the standalone Node/Express `backend/` separately.

---

## 5. API Endpoints Summary (`/api`)

- **Auth**:
  - `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`
- **Events (Protected)**:
  - `GET /api/events`, `GET /api/events/search`, `GET /api/events/:id`, `GET /api/events/:id/seats`
  - `POST /api/events` (Admin), `PUT /api/events/:id` (Admin), `DELETE /api/events/:id` (Admin), `POST /api/events/:id/add-seats` (Admin)
- **Seats & Bookings (Protected)**:
  - `POST /api/events/:id/hold-seats`, `POST /api/events/:id/book`
  - `GET /api/bookings/me`, `GET /api/bookings/:id`, `POST /api/bookings/:id/cancel`
- **Payments (Razorpay Test Mode)**:
  - `POST /api/payments/create-order`, `POST /api/payments/verify`, `POST /api/payments/webhook`, `POST /api/webhooks/razorpay`, `POST /api/payments/refund`, `POST /api/payments/simulate-test`, `GET /api/payments/:bookingId`
- **QR Tickets & Gate Validation**:
  - `GET /api/tickets/me`, `GET /api/tickets/:id`
  - `POST /api/gate/validate` (Admin/Validator — signed HMAC-SHA256 QR token check with 2-hour pre-event window & atomic status verification)
  - `POST /api/gate/validate/group-admit` (Admin/Validator — partial arrival check-in for shared group passes)
  - `POST /api/tickets/validate` (Admin/Validator), `POST /api/tickets/:id/check-in` (Admin/Validator)
- **Admin**:
  - `GET /api/admin/bookings` (Admin)
  - `GET /api/admin/validators` (Admin), `POST /api/admin/validators` (Admin), `DELETE /api/admin/validators/:id` (Admin)
- **Health**:
  - `GET /api/health`
