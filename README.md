# ERTH — Field Training Management Platform

The second version of the ERTH Matching platform — a complete system for managing field training at the Faculty of Computer Science and Engineering, New Mansoura University.

Not just team matching anymore: this version follows a trainee from registration, through training content, to delivery and evaluation of their final project.

## The problem it solves

Forming graduation teams by friendship alone often leaves a team without the skills to build its idea. ERTH Matching (v1) fixed that by suggesting skills for a project idea and matching people by skill compatibility.

Field training had the same manual problem: trainees join, assistants explain material, then trainees build a final project — with no central tool connecting trainees, trainers and admins. This platform is that tool.

## What it does

- **Training management** — trainees, trainers, training content, and the full project lifecycle from idea to delivery and evaluation
- **Roles** — trainee, trainer, admin, plus evaluator
- **Skill matching (from v1)** — publish a project idea, AI (Groq API) suggests the skills needed, matching ranks the most suitable people with a compatibility %
- **Team formation** — match by skill, or invite friends directly
- **Documents & content** — courses, lectures, materials, project proposals

Built to be general-purpose, not only for this faculty — any company or training body can manage a full training program with the same logic.

## Tech

- **Frontend** — React 19, Vite 7, React Router 7, Chart.js
- **Backend** — PHP API (`api/`), MySQL 8
- **Deploy** — Docker Compose (app + MySQL + phpMyAdmin), Hostinger guide in `HOSTINGER_DEPLOYMENT_GUIDE.md`

## Run locally

```bash
cp .env.example .env
docker compose up -d
```

App on http://localhost, phpMyAdmin on http://localhost:8080. See `DEPLOY.md` for full deployment steps.

Frontend dev (without Docker):

```bash
cd frontend
npm install
npm run dev
```

## Docs

- `ERTH_Field_Training_BRD.md` — business requirements, roles, full training flow
- `design.md` — system design
- `NMU.md` — New Mansoura University brand / UI design system
- `ERTH_Training_Platform_TODO.md` — roadmap
- `DEPLOY.md` / `HOSTINGER_DEPLOYMENT_GUIDE.md` — deployment

## Project structure

- `frontend/` — React + Vite app
- `api/` — PHP backend (`auth/`, `users/`, `admin/`, `training/`, `ai/`, `notifications/`)
- `db_dump/` — database dump for first-run import
- `docker-compose.yml` / `Dockerfile` — Docker setup

## Author

Mohamed Abed ([@M5Abed](https://github.com/M5Abed)) — ERTH Club, Faculty of Computer Science and Engineering, New Mansoura University
