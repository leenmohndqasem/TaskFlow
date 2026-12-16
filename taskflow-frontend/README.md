# TaskFlow — Full Stack Task Management & Audit System

A hybrid full-stack task management application combining relational storage in **SQL Server** with real-time activity auditing and task comments in **MongoDB**, served via a **FastAPI** backend and a **React** frontend.

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn
- **Databases:** SQL Server (users, roles, tasks), MongoDB (audit logs, comments, client metadata)
- **Frontend:** React, custom CSS (`src/index.css`, `src/App.jsx`), bundled with `build.mjs` and served on port `5173`

## Key Features

- User registration and workspace login with device and browser metadata capture.
- Role-based task visibility (`admin` and `manager` can view all tasks; `member` views personal tasks by default).
- Kanban board across `Pending`, `In Progress`, `Completed`, and `Blocked` with dynamic sequential numbering (`#1`, `#2`, ...) in the active view.
- Trash bin (`סל מחזור`) with restore and permanent removal actions.
- Task comments and MongoDB audit log viewer.

## Running Locally

### 1. Start Backend (`FastAPI` on port `8000`)

```powershell
cd "C:\Users\2021\Desktop\Full Stack Project\taskflow-backend"
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
