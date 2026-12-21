# PharmaLayout-GNN — Cleanroom Layout Viewer & Editor

A full-stack CAD/BIM-style 2D floorplan editor, synchronized 3D viewer, and conceptual rule-based compliance validator for pharmaceutical cleanroom layouts.

- **Frontend:** React 18, Vite, TypeScript (strict), Tailwind CSS, Zustand, React Three Fiber (`three`, `@react-three/fiber`, `@react-three/drei`)
- **Backend:** FastAPI, SQLAlchemy (SQLite `backend/pharmalayout.db`), Pydantic v2, IfcOpenShell (optional for IFC4 export)

---

## Prerequisites

- **Node.js** `>= 20` and **npm**
- **Python** `>= 3.11` (verified on Python `3.12`)

---

## Quick Start (One Command on Windows)

From the repository root in PowerShell:

```powershell
.\start.ps1
```

This starts:
- **FastAPI Backend** on `http://127.0.0.1:8000` (API docs at `http://127.0.0.1:8000/docs`)
- **Vite Frontend** on `http://localhost:5173`

---

## Manual Setup & Startup (Two Terminals)

### 1. Backend (FastAPI + SQLite)

```powershell
cd "backend"
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

> **Windows note:** If `python` / `pip` points to a Microsoft Store alias, use your Python 3.12 executable directly, e.g.:
> ```powershell
> & "C:\Users\Aarthy\AppData\Local\Programs\Python\Python312\python.exe" -m uvicorn app.main:app --reload --port 8000
> ```

> **IFC4 Export (`ifcopenshell`):** If `ifcopenshell` is not installed, the backend runs normally and returns an explicit `503` error when IFC export is requested. To enable IFC4 export:
> ```powershell
> pip install ifcopenshell
> ```

### 2. Frontend (React + Vite)

In a second terminal:

```powershell
cd "frontend"
npm install
npm run dev
```

Open **http://localhost:5173** in your browser. The Vite dev server proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Running Tests & Checks

### Backend Tests
```powershell
cd "backend"
python -m pytest -v
```

### Frontend Tests, Type-Check & Build
```powershell
cd "frontend"
npm run test
npm run lint
npm run build
```

---

## Key Features & Shortcuts

- **2D / Split / 3D Views:** Switch in the top toolbar; edits in 2D and Properties update 3D live.
- **Alternatives (A / B / C):** Switch between generated layouts, click **Compare** for side-by-side metrics, or **Gen** to generate new alternatives.
- **Shortcuts:**
  - `V` — Select / Move / Resize / Rotate
  - `H` — Pan
  - `R` — Add Room (pick type from left **Rooms** tab)
  - `D` — Add Door (click room wall)
  - `M` — Measure distance
  - `Ctrl+Z` / `Ctrl+Shift+Z` — Undo / Redo
  - `Ctrl+S` — Save layout
  - `Delete` / `Backspace` — Delete selected item
- **Exports:** JSON, SVG, PNG, and IFC4 (via IfcOpenShell).
- **Compliance Panel:** Runs debounced **conceptual rule-based validation** (not regulatory certification). Click any issue to highlight the affected room, equipment, or flow route in 2D and 3D.
