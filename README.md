# Clinic Management System

Multi-tenant MERN clinic SaaS with JWT authentication, granular permissions, patient and appointment management, inventory, expenses, earnings, analytics, and Excel exports.

## Roles and tenant isolation
- **Super Admin** provisions clinic tenants, creates their primary Clinic Admin, views clinic/team counts, and suspends or reactivates clinics.
- **Clinic Admin** manages their clinic, a directory of Doctors, Staff login accounts, and staff permissions.
- **Doctors are directory entries, not login accounts.** Clinic Admins and staff granted the `doctors` permission can manage doctor profiles, fees, and clinic timings.
- **Staff** can only access modules explicitly enabled for their accounts.
- Every clinic operational record is scoped to a required `clinicId`; suspended clinics cannot sign in or make authenticated API requests.
- Staff module permissions are stored as an array of `dashboard`, `patients`, `appointments`, `doctors`, `stock`, `expenses`, `earnings`, and `reports`. `manageStaff` is reserved for Clinic Admins.
- Super Admin sets each clinic's maximum active doctor quota; the API reserves a slot atomically when an active Doctor directory entry is created or reactivated.
- Login JWTs include `tenantId`, `role`, and a permissions array. The server reloads current user/clinic state and enforces the same claims and permissions on every protected request.
- Patient age is entered in years with optional months. Fees, inventory costs, expenses, earnings, dashboard values, charts, and Excel exports display Pakistani Rupees (`Rs.` / `PKR`).
- Appointments receive a daily clinic token. Completing an appointment with a paid fee automatically records one linked consultation income entry; manual income is for operations, procedures, lab tests, and dressing/injection.
- Dashboard quick actions open patient, appointment, procedure-income, and expense forms. Completed appointment rows include a printable receipt.

## Prerequisites
- Node.js 20+
- MongoDB 6+ running locally (or a MongoDB Atlas URI)

To start a local MongoDB service installed on Windows, run PowerShell as an administrator and use:
```powershell
Start-Service MongoDB
```
Or start the MongoDB server directly in its own terminal:
```powershell
New-Item -ItemType Directory -Force C:\data\db
mongod --dbpath C:\data\db
```

## Setup
Open two terminals from the project root.

### 1. Start the API

```powershell
cd server
Copy-Item .env.example .env
npm install
npm run seed
npm run dev
```
`npm run seed` is a destructive development reset: it clears the app's clinic/user/patient/appointment/stock/expense/income collections and leaves only the Super Admin account. The reset script refuses production and remote MongoDB targets unless explicitly overridden. The API listens at `http://localhost:5000`.

Before running the reset, set `SUPER_ADMIN_EMAIL` and a unique `SUPER_ADMIN_PASSWORD` of at least 12 characters in `server/.env`. The reset prints the email but never echoes the password.

The first login is the only account in the reset database. Use the Super Admin console to provision clinics, set doctor quotas, and hand off one-time generated Clinic Admin credentials. Each Clinic Admin can add Doctor directory entries and Staff login accounts, then set the staff member's module permissions.

Use a unique `SUPER_ADMIN_PASSWORD` (at least 12 characters) and a strong `JWT_SECRET`; the destructive reset refuses to run with `NODE_ENV=production`. No default Super Admin password is shipped.

### 2. Start the frontend
```powershell
cd client
Copy-Item .env.example .env
npm install
npm run dev
```
Open the Vite URL (normally `http://localhost:5173`). Sign in with the seed account.

## Configuration
Set `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `PORT`, `SUPER_ADMIN_EMAIL`, and `SUPER_ADMIN_PASSWORD` in `server/.env`. Optional transactional email uses `RESEND_API_KEY` and `EMAIL_FROM`; email failure never rolls back account creation. Set `VITE_API_URL` in `client/.env` if the API is not at `http://localhost:5000/api`.

## Free-tier deployment (demo/testing)

This repository keeps the frontend and backend independently installable. Deploy only the `client` folder to Vercel and the `server` folder to Render; use MongoDB Atlas for the database.

1. Push the project to a Git provider such as GitHub. Create a MongoDB Atlas Free cluster, a database user, and an application database. Configure Atlas Network Access for the backend host; restrict it to fixed outbound IPs when available.
2. In Render, create a **Web Service** connected to the repository with Root Directory `server`, Build Command `npm install`, and Start Command `npm start`. Set `NODE_ENV=production`, `MONGODB_URI` (Atlas URI), a unique random `JWT_SECRET` of at least 32 characters, `CLIENT_URL` (the final Vercel origin), `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (at least 12 characters), `RESEND_API_KEY`, and `EMAIL_FROM`. Render supplies `PORT`.
3. In Vercel, import the same repository with Root Directory `client`, Build Command `npm run build`, Output Directory `dist`, and environment variable `VITE_API_URL=https://<render-service>.onrender.com/api`.
4. After the Vercel URL is known, set Render's `CLIENT_URL` to that exact origin and redeploy. Verify `https://<render-service>.onrender.com/api/health`, then test login, clinic provisioning, staff creation, and email delivery.
5. To initialize a brand-new Atlas database, run `npm run seed` from `server` with the Atlas URI and `ALLOW_REMOTE_DB_RESET=true` in a one-time local environment where `NODE_ENV` is not `production`. **This is destructive:** it clears app collections. Never run it against a database containing data, and remove the override afterward. Seed is not part of the Render start/deploy command.
6. In Resend, verify a domain you control and set `EMAIL_FROM` to an address on that domain for delivery to external recipients. `onboarding@resend.dev` is the development fallback.

Render's Free web service sleeps after inactivity and its local filesystem is ephemeral. This app stores uploaded receipts, prescription slips, and clinic logos locally, so those files can be lost on restart, sleep, or deploy. Free hosting is for demos with test data only; configure durable object storage, backups, and appropriate privacy/security controls before using real clinic or patient data. Review current [Render Free limitations](https://render.com/docs/free), [Atlas Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), and [Vercel Vite deployment](https://vercel.com/docs/frameworks/frontend/vite).

## Permissions and analytics
The backend enforces the signed-in user's clinic membership and module permissions for every protected API. Sidebar visibility and direct-route guards are additional client-side UX protections, not substitutes for server authorization. Earnings and expense charts and summaries only include data permitted for the current user. Clinic suspension is checked during login and on each protected API request.

## Reports and receipts
Reports are downloaded as actual XLSX workbooks from `/api/reports/:report.xlsx`. Supported report keys: `inventory`, `stock-in`, `low-stock`, `expiry`, `appointments-daily`, `appointments-weekly`, `appointments-monthly`, `patient-visits`, `earnings-daily`, `earnings-monthly`, `earnings-yearly`, and `expenses`. Uploaded receipt files are stored under `server/uploads/receipts`.

## Scripts
- `npm run dev` in `server/`: API with nodemon.
- `npm run seed` in `server/`: clean the local app collections and create only the Super Admin.
- `npm run reset-db` in `server/`: run the same guarded clean reset directly.
- `npm run dev` in `client/`: Vite development server.
- `npm run build` in `client/`: production frontend build.
