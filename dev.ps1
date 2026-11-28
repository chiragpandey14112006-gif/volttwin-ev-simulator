$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$BackendPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $BackendPython)) {
    throw "Backend virtual environment not found at $BackendPython"
}

Write-Host "Starting VoltTwin FastAPI backend on http://127.0.0.1:8000 ..."
$BackendProc = Start-Process -FilePath $BackendPython `
    -ArgumentList "-m", "uvicorn", "app.api.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $BackendDir `
    -NoNewWindow `
    -PassThru

Write-Host "Starting VoltTwin Vite frontend on http://localhost:5173 ..."
$FrontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev", "--", "--port", "5173", "--strictPort" `
    -WorkingDirectory $FrontendDir `
    -NoNewWindow `
    -PassThru

try {
    while (-not $BackendProc.HasExited -and -not $FrontendProc.HasExited) {
        Start-Sleep -Milliseconds 500
    }
}
finally {
    if (-not $BackendProc.HasExited) {
        Stop-Process -Id $BackendProc.Id -Force
    }
    if (-not $FrontendProc.HasExited) {
        Stop-Process -Id $FrontendProc.Id -Force
    }
}
