# DayFlow

DayFlow is a personal productivity app for planning tasks, keeping notes, and building a focused work routine with a Pomodoro timer.

## Features

- Dashboard with daily task progress, focus statistics, pinned notes, and a weekly focus goal
- Tasks with priorities, due dates, recurring schedules, and optional focus-timer links
- Notes with subjects, search, pinning, autosave, and optional task links
- Brief Undo option after deleting a task or note
- Focus and break timers with named sessions and saved focus history
- Account registration and login

## Screenshots

Screenshots are not included yet. Add sanitized screenshots made with demo data to `docs/screenshots/` and link them here, for example:

```md
![DayFlow dashboard](docs/screenshots/dashboard.png)
```

Recommended screenshots: dashboard, tasks, notes, and timer. Do not include real account credentials or private task/note content.

## Tech stack

- **Frontend:** React, Vite, React Router, Axios
- **Backend:** Node.js, Express
- **Database:** MongoDB with Mongoose
- **Authentication:** JSON Web Tokens and bcrypt

## Run locally

Requirements: Node.js and npm. Use MongoDB locally or create an Atlas database.

1. Install dependencies:

   ```sh
   npm --prefix server ci
   npm --prefix client ci
   ```

2. Create local environment files:

   ```sh
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```

3. Set `MONGO_URI` and replace `JWT_SECRET` in `server/.env`. Keep `CLIENT_URLS=http://localhost:5173` for local development.

4. Start the API and frontend in separate terminals:

   ```sh
   npm --prefix server run dev
   ```

   ```sh
   npm --prefix client run dev
   ```

   Open the Vite URL shown in the client terminal (usually `http://localhost:5173`).

## Deploy

Deploy the API and frontend separately. Keep all secrets in the hosting providers' environment-variable settings; never commit `.env` files.

### 1. MongoDB Atlas

1. Create a MongoDB cluster and a database user with access to the DayFlow database.
2. Add the Render service's outbound IP addresses to the Atlas IP access list.
3. Copy the Atlas connection string. Replace its database user, password, and database name as needed; URL-encode special characters in credentials.

### 2. Backend on Render

The root `render.yaml` configures the API service:

- **Root directory:** `server`
- **Build command:** `npm ci`
- **Start command:** `npm start`
- **Health check:** `/api/health`

Create the service from the repository using the Render Blueprint. Set these environment variables in Render:

| Variable | Value |
| --- | --- |
| `MONGO_URI` | Atlas connection string |
| `JWT_SECRET` | A long, unique secret (Render can generate this for the Blueprint) |
| `CLIENT_URLS` | Exact Vercel origin, e.g. `https://your-app.vercel.app` |

For multiple trusted frontend origins, provide a comma-separated list with no trailing slashes.

### 3. Frontend on Vercel

Import the repository into Vercel and set the project root directory to `client`. The build command is `npm run build`, and the output directory is `dist`. `client/vercel.json` enables client-side route fallback.

Set this build environment variable in Vercel:

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | Render API URL plus `/api`, e.g. `https://your-api.onrender.com/api` |

After deployment, add the final Vercel origin to Render's `CLIENT_URLS` and redeploy the API. If you use a custom Vercel domain, include that origin as well.

## Environment variables

### Server

| Variable | Required | Description |
| --- | --- | --- |
| `MONGO_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret used to sign authentication tokens |
| `CLIENT_URLS` | For production | Comma-separated allowed browser origins; defaults to `http://localhost:5173` |
| `PORT` | No | API port; defaults to `5000` |

### Client

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | API base URL, including `/api` |
