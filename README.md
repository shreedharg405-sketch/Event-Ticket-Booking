# EventPulse — Event Ticket Booking System

A full-stack Event Ticket Booking System built using **Test-Driven Development (TDD)**, **SOLID** backend architecture, **Node.js + TypeScript + Express + SQLite**, and a responsive **React + Tailwind CSS** single-page application.

---

## Project Overview

EventPulse enables users to discover upcoming events, search and filter across multiple criteria, book tickets with real-time atomic seat management, and manage or cancel their reservations. Administrators have dedicated controls to create, update, and delete events, as well as add seat capacity.

### Architecture & Key Features

- **RESTful Backend API (`backend/`)**:
  - **Layered SOLID Design**: Clean separation between HTTP routes (`src/routes/`), middleware (`src/middleware/`), business logic services (`src/services/`), repository interfaces & SQLite implementations (`src/repositories/`), domain errors/types (`src/domain/`), and pure input validators (`src/utils/validators.ts`).
  - **File-Backed SQLite Database (`node:sqlite`)**: Persists `users`, `events`, and `bookings` with foreign key constraints and `BEGIN IMMEDIATE` transactions to prevent race conditions during seat allocation and cancellation.
  - **JWT Authentication & Role-Based Authorization**: Password hashing with `bcryptjs`, stateless JWT verification, and `admin` vs `user` role enforcement.
  - **Enforced Business Rules**:
    - Unique `eventCode` enforcement on both creation and updates.
    - Ticket count validation (whole numbers `>= 1` and `<= seatsAvailable`), leaving seat counts unchanged on rejected requests.
    - Past/started events cannot be booked.
    - Immutable booking snapshot storing `totalPrice` at the time of booking, `bookedAt`, and `status` (`confirmed` / `cancelled`).
    - Owner-only cancellation prior to event start, atomically restoring seats and preventing double cancellation.
- **Single-Page Frontend (`frontend/`)**:
  - Built with **React 18**, **TypeScript**, **Vite**, and **Tailwind CSS**.
  - Login & registration flows with JWT persistence and quick demo credential buttons.
  - Upcoming events dashboard with multi-criteria search/filtering (name, venue, category, date range, price range).
  - Interactive ticket booking modal with live price calculation and disabled states for sold-out or already started events.
  - **My Bookings** view with cancellation support for eligible reservations.
  - **Admin UI** for creating, editing, deleting events, and adding seats.

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js** v22.5+ (tested on Node v26.5.1, which includes built-in `node:sqlite`)
- **npm** v10+

### 1. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file (optional — defaults are provided in `src/config/env.ts` and `.env.example`):

```bash
cp .env.example .env
```

Start the backend development server (runs on `http://localhost:5000` and auto-seeds sample events + demo accounts on first startup):

```bash
npm run dev
```

#### Demo Credentials (Seeded Automatically)
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@eventtb.com` | `Admin@123` |
| **User** | `user@eventtb.com` | `User@123` |

### 2. Frontend Setup

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000` via `vite.config.ts`.

### 3. Running Tests & Generating Coverage

```bash
# Backend unit & integration tests + coverage
cd backend
npm run test:coverage

# Frontend component tests
cd ../frontend
npm test
```

See [TEST_REPORT.md](./TEST_REPORT.md) for the recorded test execution results.

---

## API Endpoints Summary

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user account |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue JWT |
| `GET` | `/api/events` | Protected | List all upcoming events |
| `GET` | `/api/events/search` | Protected | Search by `name`, `venue`, `category`, `startDate`, `endDate`, `minPrice`, `maxPrice` |
| `POST` | `/api/events` | Admin | Create a new event |
| `PUT` | `/api/events/:id` | Admin | Update event details |
| `DELETE` | `/api/events/:id` | Admin | Delete an event |
| `POST` | `/api/events/:id/book` | Protected | Book tickets (`{ "tickets": 2 }`) |
| `POST` | `/api/events/:id/add-seats` | Admin | Add seats to an event (`{ "seats": 50 }`) |
| `GET` | `/api/bookings/me` | Protected | List logged-in user's bookings |
| `POST` | `/api/bookings/:id/cancel` | Protected (Owner) | Cancel a confirmed booking before event start |

---

## Screenshots

> Add screenshots of your running application (Dashboard, Booking Modal, My Bookings, Admin Controls) in `docs/screenshots/` and link them here once captured locally.

---

## My AI Usage

### AI Tools Used
- **Antigravity (Gemini)**

### How AI Was Used
- **Architecture & TDD Planning**: Used Gemini to map the assessment requirements into SOLID repository/service layers and design the Red-Green-Refactor test matrix before writing production code.
- **Test Authoring**: Generated unit tests for validation helpers and booking/event business rules, as well as Supertest integration tests for all protected and admin endpoints.
- **Backend & Frontend Implementation**: Assisted in writing the Express TypeScript controllers/services, SQLite transaction logic, and React + Tailwind CSS UI components (`AuthForm`, `EventsDashboard`, `BookingModal`, `MyBookingsPage`, and Admin modals).
- **Documentation & Verification**: Assisted in structuring setup documentation and automating test report capture.

### Reflection on AI Impact
Using an AI assistant accelerated boilerplate creation across both the TypeScript backend and React + Tailwind frontend while letting us focus closely on strict business invariants—such as preventing seat race conditions with `BEGIN IMMEDIATE` transactions, rejecting non-integer or over-capacity ticket counts without mutating state, and enforcing owner-only cancellations. Writing the test suites first ensured every AI-generated module had to satisfy concrete behavioral assertions before moving from Red to Green.

