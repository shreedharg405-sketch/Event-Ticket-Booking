# Test Execution Report

Generated from live Vitest test runs after final build verification.

## Backend Unit, Integration, Concurrency, Payment & QR Ticket Tests (with Coverage)

```text
RUN  v2.1.9 C:/xampp/htdocs/Event TB/backend
      Coverage enabled with v8

 ✓ tests/unit/validators.test.ts (6 tests) 24ms
 ✓ tests/integration/events.test.ts (4 tests) 2165ms
   ✓ Events API (Integration) > requires authentication for all event endpoints 675ms
   ✓ Events API (Integration) > allows Admin to create, update, and delete events, while blocking non-admins 546ms
   ✓ Events API (Integration) > lists only upcoming events on GET /api/events 443ms
   ✓ Events API (Integration) > supports searching events by name, venue, category, date range, and price range 496ms
 ✓ tests/integration/paymentsAndTickets.test.ts (3 tests) 2175ms
   ✓ Razorpay Payments & QR Tickets (Integration) > creates Razorpay order from DB amount, verifies valid signature, confirms booking, and issues QR tickets 1096ms
   ✓ Razorpay Payments & QR Tickets (Integration) > rejects invalid payment signature and handles idempotent Razorpay webhooks 610ms
   ✓ Razorpay Payments & QR Tickets (Integration) > rejects late payment after hold expiry and marks payment failed cleanly 466ms
 ✓ tests/integration/auth.test.ts (5 tests) 2270ms
   ✓ Auth API (Integration) > POST /api/auth/register > registers a new user and returns a JWT token 548ms
   ✓ Auth API (Integration) > POST /api/auth/register > rejects duplicate email registration with 409 414ms
   ✓ Auth API (Integration) > POST /api/auth/login > logs in an existing user with valid credentials 597ms
   ✓ Auth API (Integration) > POST /api/auth/login > rejects wrong password with 401 610ms
 ✓ tests/unit/bookingService.test.ts (4 tests) 2788ms
   ✓ BookingService & EventService Business Rules (Unit) > rejects duplicate event codes on create and update 811ms
   ✓ BookingService & EventService Business Rules (Unit) > enforces ticket count rules and preserves seatsAvailable on invalid booking 664ms
   ✓ BookingService & EventService Business Rules (Unit) > prevents booking past events 638ms
   ✓ BookingService & EventService Business Rules (Unit) > stores snapshot totalPrice and handles cancellation rules properly 670ms
 ✓ tests/integration/concurrency.test.ts (4 tests) 3680ms
   ✓ Concurrency & Seat Hold Rules (Integration) > allows only one user to hold the same seat when two users request simultaneously 1025ms
   ✓ Concurrency & Seat Hold Rules (Integration) > prevents over-allocating inventory when two users simultaneously book 4 out of 5 seats 1236ms
   ✓ Concurrency & Seat Hold Rules (Integration) > rejects all-or-nothing seat hold if even one requested seat is unavailable 731ms
   ✓ Concurrency & Seat Hold Rules (Integration) > releases expired seat holds automatically so other users can reserve them 684ms
 ✓ tests/integration/bookings.test.ts (4 tests) 4183ms
   ✓ Bookings API (Integration) > books tickets, deducts seats, records booking details, and returns them in GET /api/bookings/me 1560ms
   ✓ Bookings API (Integration) > rejects invalid ticket counts or overbooking without changing seatsAvailable 723ms
   ✓ Bookings API (Integration) > allows Admin only to add seats via POST /api/events/:id/add-seats 690ms
   ✓ Bookings API (Integration) > enforces cancellation ownership, restores seats, and blocks double or past cancellations 1205ms

 Test Files  7 passed (7)
      Tests  30 passed (30)
   Start at  23:22:41
   Duration  9.22s (transform 2.51s, setup 0ms, collect 17.08s, tests 17.29s, environment 5ms, prepare 5.54s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   66.52 |    65.66 |   87.78 |   66.52 |                   
 src               |   96.62 |    42.85 |     100 |   96.62 |                   
  app.ts           |   96.62 |    42.85 |     100 |   96.62 | 71-72,125         
 src/config        |       0 |        0 |       0 |       0 |                   
  env.ts           |       0 |        0 |       0 |       0 | 1-24              
 src/db            |   33.51 |    42.85 |   66.66 |   33.51 |                   
  database.ts      |   69.41 |    42.85 |     100 |   69.41 | ...03,214-223,241 
  seed.ts          |    2.06 |      100 |       0 |    2.06 | 4-8,15-108        
 src/domain        |   19.62 |    85.71 |      75 |   19.62 |                   
  errors.ts        |   93.93 |      100 |   85.71 |   93.93 | 34-35             
  types.ts         |       0 |        0 |       0 |       0 | 1-125             
 src/middleware    |   74.07 |    68.75 |     100 |   74.07 |                   
  ...Middleware.ts |   77.77 |    76.92 |     100 |   77.77 | 20-22,28-29,36-38 
  errorHandler.ts  |   66.66 |    33.33 |     100 |   66.66 | 16-22             
 src/repositories  |   78.24 |    72.65 |    90.9 |   78.24 |                   
  interfaces.ts    |       0 |        0 |       0 |       0 | 1-107             
  ...Repository.ts |      80 |    55.55 |   77.77 |      80 | ...56-157,187-196 
  ...Repository.ts |   90.58 |    75.75 |    90.9 |   90.58 | ...48-149,179-193 
  ...Repository.ts |   90.32 |    71.42 |     100 |   90.32 | 34-35,66-69       
  ...Repository.ts |     100 |    78.78 |     100 |     100 | ...,74,86,132,154 
  ...Repository.ts |   93.69 |       75 |   91.66 |   93.69 | 97-98,108-112     
  ...Repository.ts |   94.59 |    77.77 |     100 |   94.59 | 28-29             
 src/routes        |   68.02 |    59.42 |      90 |   68.02 |                   
  adminRoutes.ts   |   36.66 |      100 |     100 |   36.66 | 14-33             
  authRoutes.ts    |   63.04 |      100 |     100 |   63.04 | 34-50             
  bookingRoutes.ts |   68.08 |     62.5 |     100 |   68.08 | 10-11,28-29,33-43 
  eventRoutes.ts   |   88.09 |    60.71 |     100 |   88.09 | ...07,116-117,131 
  paymentRoutes.ts |   52.22 |       40 |      50 |   52.22 | ...1,75-89,93-103 
  ticketRoutes.ts  |   69.09 |    54.54 |     100 |   69.09 | ...32,40-41,45-55 
 src/services      |   67.48 |    62.36 |   86.11 |   67.48 |                   
  authService.ts   |   91.04 |    72.72 |     100 |   91.04 | 57-58,72-73,76-77 
  ...ingService.ts |   69.14 |    70.58 |   71.42 |   69.14 | ...31-232,239-240 
  eventService.ts  |   84.24 |    77.35 |     100 |   84.24 | ...88-189,194-195 
  ...entService.ts |   55.23 |    43.75 |      75 |   55.23 | ...49-350,390-391 
  ticketService.ts |   64.02 |    43.47 |   85.71 |   64.02 | ...65-166,169-177 
 src/utils         |   83.15 |    78.94 |     100 |   83.15 |                   
  validators.ts    |   83.15 |    78.94 |     100 |   83.15 | ...02-103,106-107 
-------------------|---------|----------|---------|---------|-------------------
```

## Frontend Component Tests

```text
RUN  v2.1.9 C:/xampp/htdocs/Event TB/frontend

 ✓ tests/App.test.tsx (2 tests) 307ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  23:23:03
   Duration  7.60s (transform 680ms, setup 439ms, collect 2.28s, tests 307ms, environment 2.01s, prepare 310ms)
```