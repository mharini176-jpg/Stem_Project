# FaceAttend AI — Facial Recognition Attendance Using Multi-Frame LBPH Validation

An enterprise-grade AI Facial Recognition Attendance Management System built around the IEEE research architecture **Facial Recognition Attendance Using Multi-Frame LBPH Validation**.

## Architecture Overview

1. **Frontend (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui-style Radix primitives + Framer Motion + Recharts + TanStack Query + Zustand + Socket.IO Client.
2. **Backend API (`backend/`)**: Node.js + Express.js + TypeScript + JWT + RBAC (`ADMIN`, `FACULTY`, `STUDENT`) + Socket.IO + Zod validation + Prisma ORM (MySQL) with automatic local SQLite (`node:sqlite`) fallback when MySQL is unavailable.
3. **Python AI Service (`ai-service/`)**: Starlette + Uvicorn microservice executing OpenCV Haar Cascade / dlib HOG detection, dlib 68-point facial landmark alignment, OpenCV LBPH recognition, and stateful **5-consecutive-frame identity validation**.
4. **Database (`database/`)**: Prisma MySQL schema (`database/prisma/schema.prisma`), initial SQL migration (`database/migrations/0001_init/migration.sql`), and separated demonstration seed dataset (`isDemo=true`).

## Published IEEE Research Benchmarks Reflected in Analytics

- **Single-Frame Accuracy**: `87.4%` → **Five-Frame Accuracy**: `98.0%`
- **Single-Frame Impostor FAR**: `18.7%` → **Five-Frame Impostor FAR**: `3.1%`
- **Equal Error Rate (EER)**: `12.5%`
- **Processing Throughput**: `10.6–18.2 FPS` (10–60 classroom occupancy)
- **Experimental Dataset**: `60` enrolled students across `15` trials
- **Research Scope Note**: Photo/video replay spoofing (liveness detection) was not evaluated in the paper and is documented as a future enhancement.

---

## Quick Start (Development)

### 1. Environment Setup
Copy `.env.example` to `.env` at the repository root and update secrets as needed.

### 2. Database Setup (MySQL + Prisma OR Local SQLite Fallback)
- **With MySQL**:
  ```bash
  npm run prisma:generate
  npm run prisma:migrate
  npm run prisma:seed
  ```
- **Local Development without MySQL installed**:
  Set `DB_DRIVER=auto` (default) or `DB_DRIVER=sqlite` in `.env`. On startup, the backend automatically creates all 12 relational tables in `database/faceattend_local.db` and seeds demonstration accounts/data.

### 3. Start Services
```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend Dashboard (http://localhost:5173)
npm run dev:frontend

# Terminal 3 — Python AI Computer Vision Service (http://localhost:8000)
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Demo Credentials
- **Admin**: `admin@faceattend.ai` / `Admin@123`
- **Faculty**: `faculty@faceattend.ai` / `Faculty@123`
- **Student**: `student@faceattend.ai` / `Student@123`

---

## Production Build & Docker Deployment

```bash
# Build backend & frontend production bundles
npm run build

# Or launch full stack (MySQL + Python AI + Node Backend + Nginx Frontend)
docker compose up --build -d
```

## Verification Tests

```bash
# Python 5-frame validator & image quality tests
python -m unittest discover -s ai-service/tests -v

# Backend API integration, RBAC, duplicate prevention & report export tests
npm --prefix backend test
```
