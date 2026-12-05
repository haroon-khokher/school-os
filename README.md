# Campus SchoolOS + FeeCollect

School management with online fee collection: admissions, attendance, fee vouchers, payments, bank
reconciliation, results and dashboards, with a separate login for **admin, teacher, parent and student**.

**Stack:** React 19 + Vite, Tailwind, React Router, TanStack Query, React Hook Form + Zod, Recharts,
Socket.IO · Node + Express 5, MongoDB + Mongoose, JWT (httpOnly cookie), bcryptjs, helmet,
PDFKit, ExcelJS, node-cron · Jest + Supertest.

```
server/src   config/  models/  services/ (business rules)  routes/  middleware/  validation/  jobs/  seed/
server/tests Jest + Supertest against a real in-memory MongoDB replica set
client/src   pages/  layout/  ui/ (shared components)  api/  auth/  realtime/  lib/
```

## Run it locally

You need Node 20+ and a MongoDB. Payments use MongoDB **transactions**, so use a free
[MongoDB Atlas](https://www.mongodb.com/atlas) cluster, or run a local replica set
(`mongod --replSet rs0`, then `mongosh --eval "rs.initiate()"`). A plain local `mongod` also works for
development; payments then fall back to an in-process lock (the server prints a warning).

```bash
# 1. API
cd server
cp .env.example .env          # set MONGODB_URI and a JWT_SECRET of 32+ characters
npm install
npm run seed                  # ~800 students, 12 months of fees, attendance, results (about 10 seconds)
                              # refuses to run on a database that already has students;
                              # to wipe it and start fresh: npm run seed -- --force
npm run dev                   # http://localhost:5000

# 2. React app (second terminal)
cd client
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

**Demo logins** (after `npm run seed`)

| Role    | Login     | Password     | What you see |
|---------|-----------|--------------|--------------|
| Admin   | `admin`   | `Admin@123`  | everything |
| Teacher | `teacher` | `Teacher@123`| Playgroup A and B only |
| Parent  | `parent`  | `Parent@123` | two children, their fees, attendance and results |
| Student | `student` | `Student@123`| their own record |

You can also sign in with an email, a phone number (`0300-…`) or a GR number. All seeded data is fake
(phone numbers sit in an obviously fake `0300-0xxxxxx` range).

## Tests

```bash
cd server && npm test      # 73 tests, real transactions on an in-memory MongoDB replica set
cd client && npm run lint && npm run build
```

The first run downloads a MongoDB binary for `mongodb-memory-server` (needs internet once).

## The four milestones

| # | Milestone | Where it lives |
|---|-----------|----------------|
| 1 | Login, roles, admissions, Excel import | `routes/auth.js`, `routes/students.js`, `services/importService.js` (every failed row is reported with all its reasons) |
| 2 | Classes, attendance, parent portal | `services/attendanceService.js` (whole class on one screen, monthly % per student), `pages/AttendancePage.jsx`, family dashboard |
| 3 | Vouchers, payments, ledger, reconciliation | `services/voucherService.js`, `money.js`, `ledger.js`, `paymentService.js`, `reconciliationService.js` |
| 4 | Results, dashboards, tests, deployment | `services/resultService.js`, `dashboardService.js`, `tests/`, `render.yaml`, `client/vercel.json` |
| Stretch | WhatsApp fee-due and absence alerts, every message logged | `services/whatsappService.js`, `models/Message.js` |

## How the money rules work

- Amounts are **whole rupees** (integers). Fractions are rejected.
- A voucher stores what was **billed** (fee items, discount, late-fee amount). It never stores a balance.
  `paid`, `lateFee`, `remaining` and `status` are always **derived from the payment records**
  (`services/money.js`, and the same maths as one MongoDB aggregation in `services/ledger.js`;
  a test proves both give identical answers for every voucher).
- Late fee: a flat Rs 500 (`config/school.js`) is added only if the base fee was not fully paid by the due date.
- A **Rs 3,500 payment on a Rs 5,000 voucher always leaves exactly Rs 1,500 due** (`tests/money.test.js`, `billing.test.js`).
- Every payment is recorded inside a **MongoDB transaction** that first touches the voucher, so two
  simultaneous payments conflict and the second sees the first (tested: only one of two Rs 3,000 payments on a Rs 5,500 voucher succeeds).
  Submitting the same form twice is harmless (idempotency key).
- A **unique index on student + month** means running voucher generation twice never bills anyone twice.
- Sibling discount: 10% off tuition for every child after the first in a family (families = same guardian phone).
  Scholarships (percent or fixed Rs) are managed under *Fee Setup*.

## Roles are enforced on the server

Every route checks the role, and `services/scope.js` turns a role into data access: a parent only ever reaches
their own children, a teacher only their own sections, a student only themselves. Changing an id in the URL returns
403 (see `tests/access.test.js`). Teachers have no access to fees at all. Other protections: bcrypt passwords,
httpOnly JWT cookie, account lockout after 5 wrong passwords, rate limiting, helmet, request validation with Zod
on every route, an origin check on state-changing requests, and Socket.IO events that carry ids only.

## Using the app

- **Admin:** *Students* (admit, edit, Excel import with a template and a downloadable failure report) → *Fee Setup*
  → *Vouchers* (issue a month, download all PDFs, collect payments) → *Payments* → *Defaulters* (live list, WhatsApp
  reminders) → *Bank Reconciliation* (upload CSV; rows that quote a voucher number become payments, the rest are listed
  for review and can be matched by hand) → *Results* (create an exam, enter marks, merit list, report cards) →
  *Accounts* (create teacher / parent / student logins, assign class teachers, reset passwords).
- **Teacher:** mark a whole class on one phone screen, see monthly attendance %, enter marks for their own sections.
- **Parent:** children's fee status, attendance, results; pay a voucher online through the **JazzCash / Easypaisa sandbox**.
- Screens update live through Socket.IO when anything changes.

Bank CSV format: a header row with a reference column (`Reference`), a narration column (`Narration` / `Description`),
an amount column (`Amount` / `Credit`) and optionally a date. Example narration: `IBFT fee VCH-202611-GR1001`.
Voucher numbers look like `VCH-202611-GR1001` and are printed on every voucher with a QR code.

## Deployment

1. **Database:** create a MongoDB Atlas cluster, allow Render's IPs (or 0.0.0.0/0), copy the connection string.
2. **API on Render:** New → Blueprint → this repo (`render.yaml`). Set `MONGODB_URI` and `PUBLIC_SERVER_FILE` (or `CLIENT_ORIGIN`) to the Vercel URL, such as `https://school-os-ochre.vercel.app`.
   Run `npm run seed` once from the Render shell (or locally with the Atlas URI) to load demo data.
3. **React on Vercel:** root directory `client`, environment variable `VITE_API_URL=https://<your-render-app>.onrender.com/api`.
   `client/vercel.json` already rewrites all routes to `index.html`.

The login cookie is `SameSite=None; Secure` in production because the app and API are on different sites.

## Honest notes

- JazzCash / Easypaisa run through a **sandbox adapter** (`services/gateway.js`): no real money moves, a mobile number
  ending in `0000` is declined. Replace `charge()` / `refund()` with the provider SDK to go live.
- WhatsApp messages are really sent only when `WHATSAPP_ENABLED=true` with a Cloud API token and phone number id;
  otherwise they are logged with status `disabled`.
- The monthly voucher job runs inside the API process, so on a free Render instance that sleeps it can miss the 1st.
  Use a paid instance or press *Generate* on the Vouchers page (it is safe to run any number of times).
- "Forgot password" is handled by the school office (admin resets it under *Accounts*); there is no email service.
- Measured on 1,000 students / 12,000 vouchers: dashboard ≈ 2 s, a whole-school voucher PDF run ≈ 2 s, lists under 0.5 s.
