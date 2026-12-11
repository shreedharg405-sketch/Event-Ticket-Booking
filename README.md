# EventPulse — Event Ticket Booking System

A full-stack Event Discovery, Concurrency-Safe Seat Reservation, Razorpay Test Payment, and QR Digital Ticketing platform built using **Test-Driven Development (TDD)**, **SOLID** modular monolith architecture, **Node.js + TypeScript + Express + SQLite (with PostgreSQL Prisma Schema)**, and a responsive **React + Tailwind CSS** SPA.

---

## 1. Project Overview & Features

EventPulse supports three distinct user workflows:
- **Customer**: Register & login → Discover & live-search upcoming events → Select seats on an interactive seat map → Hold seats for 5 minutes → Complete Razorpay test checkout (HMAC-SHA256 verified) → Receive unique QR digital tickets → View bookings & cancel before event start.
- **Administrator**: Create, update, and delete events → Add seat capacity → View total revenue, ticket sales, and reservation records.
- **Ticket Validator**: Scan or enter QR ticket codes → Verify booking & check-in eligibility → Mark tickets used while rejecting duplicate entry or cancelled tickets.

---

## 2. Technology Stack & Database Design

- **Backend**: Node.js, TypeScript, Express, `bcryptjs`, `jsonwebtoken`, `qrcode`, `node:sqlite` (with `BEGIN IMMEDIATE` concurrency transactions), plus PostgreSQL-ready Prisma schema in `backend/prisma/schema.prisma`.
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS (White, Maroon & Polished Gold theme, mobile-responsive).
- **Testing**: Vitest, Supertest, React Testing Library.

### Core 7-Table Schema
1. `users` (`id`, `name`, `email` unique, `password_hash`, `role`: `user` | `admin` | `validator`)
2. `events` (`id`, `event_code` unique, `name`, `venue`, `category`, `date_time`, `ticket_price`, `seats_available`, `total_seats`)
3. `event_seats` (`id`, `event_id`, `seat_label`, `status`: `AVAILABLE` | `HELD` | `BOOKED`, `booking_id`, `hold_expires_at`, unique `(event_id, seat_label)`)
4. `bookings` (`id`, `user_id`, `event_id`, `tickets`, `total_price` snapshot, `booked_at`, `status`: `pending_payment` | `confirmed` | `cancelled` | `expired`)
5. `booking_seats` (`booking_id`, `event_seat_id`)
6. `payments` (`id`, `booking_id`, `razorpay_order_id` unique, `payment_id`, `amount_paise`, `status`: `CREATED` | `CAPTURED` | `FAILED` | `REFUNDED`)
7. `tickets` (`id`, `booking_id`, `booking_seat_id`, `seat_label`, `ticket_code` unique, `qr_code_data_url`, `checked_in_at`, `status`: `ACTIVE` | `CANCELLED`)

---

## 3. Local Setup & Running Instructions

### Prerequisites
- **Node.js** v22.5+ (tested on Node v26.5.1)
- **npm** v10+

### Backend Setup

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

Runs on `http://localhost:5000` and seeds demo accounts and sample events idempotently on startup:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Customer** | `user@eventtb.com` | `User@123` |
| **Admin** | `admin@eventtb.com` | `Admin@123` |
| **Ticket Validator** | `validator@eventtb.com` | `Validator@123` |

### Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Runs on `http://localhost:5173` and proxies `/api` to `http://localhost:5000`.

### Running Tests

```bash
# Backend unit, integration, concurrency, Razorpay & QR ticket tests
cd backend
npm run test:coverage

# Frontend component tests
cd ../frontend
npm test
```

See [TEST_REPORT.md](./TEST_REPORT.md) for the recorded test output and coverage report.

---

## 4. API Endpoints Summary (`/api`)

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- **Events (Protected)**:
  - `GET /api/events`, `GET /api/events/search`, `GET /api/events/:id`, `GET /api/events/:id/seats`
  - `POST /api/events` (Admin), `PUT /api/events/:id` (Admin), `DELETE /api/events/:id` (Admin), `POST /api/events/:id/add-seats` (Admin)
- **Seats & Bookings (Protected)**:
  - `POST /api/events/:id/hold-seats`, `POST /api/events/:id/book`
  - `GET /api/bookings/me`, `GET /api/bookings/:id`, `POST /api/bookings/:id/cancel`
- **Payments (Razorpay Test Mode)**:
  - `POST /api/payments/create-order`, `POST /api/payments/verify`, `POST /api/payments/webhook`, `POST /api/payments/simulate-test`, `GET /api/payments/:bookingId`
- **QR Tickets & Validation**:
  - `GET /api/tickets/me`, `GET /api/tickets/:id`
  - `POST /api/tickets/validate` (Admin/Validator), `POST /api/tickets/:id/check-in` (Admin/Validator)
- **Admin**:
  - `GET /api/admin/bookings` (Admin)

---

## 5. Screenshots

> Capture screenshots of the running application (Login, Upcoming Events, Interactive Seat Map, Razorpay Checkout, My QR Tickets, Ticket Validator, Admin Sales) under `docs/screenshots/` and link them here before final submission.

---

## 6. My AI Usage

### AI Tools Used
- **Google Antigravity (Gemini)**: Primary coding assistant for TDD test authoring, modular backend implementation, frontend UI development, and bug fixing.
- **ChatGPT**: Used for architectural roadmap planning, feature prioritization, and review checklist design.

### How AI Was Used
- **TDD & Concurrency Design**: Used Antigravity to write Red-phase Vitest/Supertest tests first (including simultaneous seat hold races, hold expiry, Razorpay HMAC signature/webhook verification, and duplicate QR check-in rejection) before implementing the services.
- **Full-Stack Implementation**: Assisted with the 7-table schema, transaction boundaries, Razorpay test checkout simulator, QR pass generation, mobile responsiveness, and White/Maroon/Gold Tailwind styling.
- **Manual Review & Verification**: Reviewed all business rules, security boundaries (server-side price calculation and secret-key isolation), and verified live execution via `vitest` and `vite build`.

### Reflection on AI Impact
Combining structured planning with strict Red-Green-Refactor TDD allowed rapid delivery of complex differentiators (seat holds, Razorpay signature verification, and QR ticket validation) while ensuring every invariant was protected by automated tests.
