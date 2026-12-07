# JRS Coaching Platform (React + Python)

A full-stack coaching institute web application with a **React (Vite + React Router)** frontend and a **Python 3.14 + SQLite** backend.

## Architecture & Folder Structure
- **`frontend/`**: React 18 SPA (`src/pages/`, `src/components/`, `src/context/AuthContext.jsx`, `src/lib/api.js`) built with Vite.
- **`backend/`**: Python HTTP server (`backend/server.py`), REST APIs, Server-Sent Events (SSE) live-alert broker, PBKDF2 auth, SQLite storage (`backend/db.py`), and HTTP Range video streaming.

```text
jrs-coaching/
├── backend/
│   ├── db.py
│   └── server.py
├── frontend/
│   ├── src/
│   ├── index.html
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.js
├── README.md
└── render.yaml
```

## Key Features
- **Separate Role Login Portals**:
  - **Student Portal** (`/login/student` → `/student`): Self-registration, live class joining, recorded lecture playback, course enrollment, real-time live alert banners, and unread notification inbox.
  - **Teacher Portal** (`/login/teacher` → `/teacher`): Schedule & host live classes (built-in Jitsi WebRTC room or external meeting link), go live with instant student alerts, in-browser screen/camera `MediaRecorder` lecture studio, MP4/WebM upload, and live alert broadcasting.
  - **Admin Console** (`/login/admin` → `/admin`): Manage teacher/student/admin accounts, create & assign courses, monitor live classes & recordings, and broadcast institute-wide live alerts.
- **Real-Time Live Alerts & Notifications**: Server-Sent Events (`GET /api/events`) push urgent live alert banners, audio chimes, and desktop notifications immediately, paired with a persistent Notification Bell inbox.

## Quick Start

### Option 1: Single Command (Python serves the built React app)
```powershell
python backend/server.py
```
Then open [http://127.0.0.1:8000](http://127.0.0.1:8000).

### Option 2: React Dev Server (HMR) + Python Backend
Terminal 1 (Python API backend):
```powershell
python backend/server.py
```
Terminal 2 (React Vite dev server proxying `/api` and `/media` to Python):
```powershell
cd frontend
npm run dev
```
Then open [http://localhost:5173](http://localhost:5173).

## Cloud Deployment (Vercel Frontend + Render Python Backend)

1. **Deploy Python Backend on Render** (using [`render.yaml`](render.yaml)):
   - Go to [Render](https://render.com) → **New +** → **Blueprint** → select your GitHub repository.
   - Render starts `python backend/server.py` with `/api/health` checks and CORS enabled for `*.vercel.app`.
   - Copy your Render URL (e.g., `https://jrs-coaching-backend.onrender.com`).

2. **Deploy React Frontend on Vercel**:
   - Root Directory: `frontend`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Environment Variable: `VITE_API_BASE` = `https://jrs-coaching-backend.onrender.com`

## Demo Credentials
| Role | Login Route | Email | Password |
| :--- | :--- | :--- | :--- |
| **Student** | `/login/student` | `rohan.student@jrscoaching.edu` | `Student@123` |
| **Teacher** | `/login/teacher` | `arjun.teacher@jrscoaching.edu` | `Teacher@123` |
| **Admin** | `/login/admin` | `admin@jrscoaching.edu` | `Admin@123` |
