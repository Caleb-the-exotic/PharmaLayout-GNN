$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

# Prefer Python 3.12 if 'python' is the Windows Store stub
$PythonExe = "python"
$Py312 = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
if (Test-Path $Py312) {
    $PythonExe = $Py312
}

Write-Host "Starting PharmaLayout-GNN Backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath $PythonExe `
    -ArgumentList "-m", "uvicorn", "app.main:app", "--reload", "--port", "8000" `
    -WorkingDirectory $BackendDir `
    -PassThru

Write-Host "Starting PharmaLayout-GNN Frontend on http://localhost:5173 ..." -ForegroundColor Cyan
try {
    Set-Location $FrontendDir
    npm run dev
}
finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "Stopping Backend (PID $($BackendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force
    }
}
