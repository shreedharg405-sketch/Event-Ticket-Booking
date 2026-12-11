# Test Execution Report

Generated from live Vitest test runs after final build verification.

## Backend Unit & Integration Tests (with Coverage)

```text
RUN  v2.1.9 C:/xampp/htdocs/Event TB/backend
      Coverage enabled with v8

 ✓ tests/unit/validators.test.ts (6 tests) 20ms
 ✓ tests/integration/events.test.ts (4 tests) 3415ms
   ✓ Events API (Integration) > requires authentication for all event endpoints 1195ms
   ✓ Events API (Integration) > allows Admin to create, update, and delete events, while blocking non-admins 799ms
   ✓ Events API (Integration) > lists only upcoming events on GET /api/events 658ms
   ✓ Events API (Integration) > supports searching events by name, venue, category, date range, and price range 753ms
 ✓ tests/integration/auth.test.ts (5 tests) 3550ms
   ✓ Auth API (Integration) > POST /api/auth/register > registers a new user and returns a JWT token 1058ms
   ✓ Auth API (Integration) > POST /api/auth/register > rejects duplicate email registration with 409 562ms
   ✓ Auth API (Integration) > POST /api/auth/login > logs in an existing user with valid credentials 883ms
   ✓ Auth API (Integration) > POST /api/auth/login > rejects wrong password with 401 924ms
 ✓ tests/unit/bookingService.test.ts (4 tests) 4824ms
   ✓ BookingService & EventService Business Rules (Unit) > rejects duplicate event codes on create and update 1302ms
   ✓ BookingService & EventService Business Rules (Unit) > enforces ticket count rules and preserves seatsAvailable on invalid booking 1012ms
   ✓ BookingService & EventService Business Rules (Unit) > prevents booking past events 974ms
   ✓ BookingService & EventService Business Rules (Unit) > stores snapshot totalPrice and handles cancellation rules properly 1528ms
 ✓ tests/integration/bookings.test.ts (4 tests) 6512ms
   ✓ Bookings API (Integration) > books tickets, deducts seats, records booking details, and returns them in GET /api/bookings/me 1676ms
   ✓ Bookings API (Integration) > rejects invalid ticket counts or overbooking without changing seatsAvailable 1099ms
   ✓ Bookings API (Integration) > allows Admin only to add seats via POST /api/events/:id/add-seats 1227ms
   ✓ Bookings API (Integration) > enforces cancellation ownership, restores seats, and blocks double or past cancellations 2500ms

 Test Files  5 passed (5)
      Tests  23 passed (23)
   Start at  09:47:41
   Duration  10.99s (transform 1.02s, setup 0ms, collect 8.70s, tests 18.32s, environment 4ms, prepare 3.09s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   70.48 |    74.56 |   91.42 |   70.48 |                   
 src               |    92.5 |    66.66 |     100 |    92.5 |                   
  app.ts           |    92.5 |    66.66 |     100 |    92.5 | 49-50,68          
 src/config        |       0 |        0 |       0 |       0 |                   
  env.ts           |       0 |        0 |       0 |       0 | 1-18              
 src/db            |   23.72 |       60 |      50 |   23.72 |                   
  database.ts      |   89.65 |       60 |     100 |   89.65 | 22-23,95          
  seed.ts          |    2.24 |      100 |       0 |    2.24 | 4-8,15-99         
 src/domain        |   28.44 |    85.71 |      75 |   28.44 |                   
  errors.ts        |   93.93 |      100 |   85.71 |   93.93 | 34-35             
  types.ts         |       0 |        0 |       0 |       0 | 1-76              
 src/middleware    |   74.07 |    66.66 |     100 |   74.07 |                   
  ...Middleware.ts |   77.77 |       75 |     100 |   77.77 | 20-22,28-29,39-41 
  errorHandler.ts  |   66.66 |    33.33 |     100 |   66.66 | 16-22             
 src/repositories  |   78.73 |    75.51 |   95.45 |   78.73 |                   
  interfaces.ts    |       0 |        0 |       0 |       0 | 1-51              
  ...Repository.ts |   94.59 |       70 |     100 |   94.59 | 37-38,103-104     
  ...Repository.ts |   94.96 |    79.31 |     100 |   94.96 | ...32-133,173-174 
  ...Repository.ts |   94.59 |    77.77 |     100 |   94.59 | 28-29             
 src/routes        |   90.54 |    67.64 |     100 |   90.54 |                   
  authRoutes.ts    |     100 |      100 |     100 |     100 |                   
  bookingRoutes.ts |   88.23 |     62.5 |     100 |   88.23 | 10-11,28-29       
  eventRoutes.ts   |   89.24 |       60 |     100 |   89.24 | ...55,73-74,83-84 
 src/services      |   85.53 |     77.5 |     100 |   85.53 |                   
  authService.ts   |   91.04 |    72.72 |     100 |   91.04 | 57-58,72-73,76-77 
  ...ingService.ts |   83.33 |       80 |     100 |   83.33 | ...83,91-92,96-97 
  eventService.ts  |   83.49 |    76.92 |     100 |   83.49 | ...36-137,141-142 
 src/utils         |   83.15 |    78.94 |     100 |   83.15 |                   
  validators.ts    |   83.15 |    78.94 |     100 |   83.15 | ...02-103,106-107 
-------------------|---------|----------|---------|---------|-------------------
```

## Frontend Component Tests

```text
RUN  v2.1.9 C:/xampp/htdocs/Event TB/frontend

 ✓ tests/App.test.tsx (2 tests) 780ms
   ✓ Frontend App > renders the EventPulse authentication view when logged out 562ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  09:47:56
   Duration  8.31s (transform 716ms, setup 842ms, collect 1.97s, tests 780ms, environment 2.53s, prepare 1.31s)
```