param(
    [int]$WebPort = 5173,
    [int]$ApiPort = 8000,
    [string]$Python
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Python) { $Python = Join-Path $root '.venv/Scripts/python.exe' }
if (-not (Test-Path -LiteralPath $Python -PathType Leaf)) {
    throw 'Create .venv and install backend/requirements.txt first, or pass -Python.'
}
$Python = (Resolve-Path -LiteralPath $Python).Path
$previousTarget = $env:STUDIO_API_TARGET
$api = $null
Push-Location $root
try {
    New-Item -ItemType Directory -Force .qa | Out-Null
    $env:STUDIO_API_TARGET = "http://127.0.0.1:$ApiPort"
    $api = Start-Process -FilePath $Python -ArgumentList @(
        '-m','uvicorn','backend.main:app','--host','127.0.0.1','--port',"$ApiPort"
    ) -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardError .qa/backend-start.log
    $ready = $false
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        if ($api.HasExited) { throw 'FastAPI exited. See .qa/backend-start.log.' }
        try {
            $health = Invoke-RestMethod "$env:STUDIO_API_TARGET/api/health" -TimeoutSec 1
            if ($health.status -eq 'ready') { $ready = $true; break }
        } catch {}
        Start-Sleep -Milliseconds 250
    }
    if (-not $ready -or $api.HasExited) { throw 'FastAPI did not start. See .qa/backend-start.log.' }
    npm.cmd run dev -- --port $WebPort --strictPort --configLoader native
} finally {
    if ($api -and -not $api.HasExited) { Stop-Process -Id $api.Id }
    $env:STUDIO_API_TARGET = $previousTarget
    Pop-Location
}

