@echo off
setlocal

set "ROOT=%~dp0"
set "BACKEND_DIR=%ROOT%backend"
set "FRONTEND_DIR=%ROOT%frontend"

set "PYTHON_EXE=python"
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
    set "PYTHON_EXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
)

echo Starting PharmaLayout-GNN Backend on http://127.0.0.1:8000 ...
start "PharmaLayout-GNN Backend" cmd /k "cd /d "%BACKEND_DIR%" && "%PYTHON_EXE%" -m uvicorn app.main:app --reload --port 8000"

echo Starting PharmaLayout-GNN Frontend on http://localhost:5173 ...
start "PharmaLayout-GNN Frontend" cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev"

timeout /t 2 /nobreak >nul
start "" "http://localhost:5173"

endlocal
