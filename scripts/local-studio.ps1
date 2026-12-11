param(
    [ValidateSet('Start', 'Stop', 'Restart', 'Status', 'Serve')]
    [string]$Action = 'Start',
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root '.qa\local-studio'
$webUrl = 'http://127.0.0.1:4195'
$apiUrl = 'http://127.0.0.1:8000'
$sha = [System.Security.Cryptography.SHA256]::Create()
try {
    $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($root.ToUpperInvariant()))
} finally {
    $sha.Dispose()
}
$taskName = 'SpatialOmicsStudio-' + ([BitConverter]::ToString($hash, 0, 6) -replace '-', '')
$latestPath = Join-Path $runtime 'latest.txt'

function Get-Task {
    Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
}

function Test-TaskRunning {
    (Get-Task).State -in @('Running', 'Queued')
}

function Get-RunDirectory {
    if (Test-Path -LiteralPath $latestPath) {
        $id = (Get-Content -LiteralPath $latestPath -Raw).Trim()
        if ($id -match '^\d{8}-\d{6}-[0-9a-f]{8}$') { Join-Path $runtime $id }
    }
}

function Write-StudioLog([string]$Message) {
    Add-Content -LiteralPath (Join-Path $runDir 'launcher.log') -Value "[$(Get-Date -Format o)] $Message"
}

function Get-StudioPortListeners {
    Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -in @(4195, 8000)
}

function Assert-PortsFree {
    $listeners = @(Get-StudioPortListeners)
    if ($listeners.Count) {
        $details = $listeners | ForEach-Object {
            $name = (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName
            "$($_.LocalAddress):$($_.LocalPort), PID $($_.OwningProcess) ($name)"
        }
        throw "Studio's fixed ports are occupied: $($details -join '; '). Stop the existing service before trying again. No existing process was terminated."
    }
}

function Assert-Dependencies {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) { throw 'Node.js was not found. Install Node.js 22.12+ and open the launcher again.' }
    $nodeVersion = [version]((& $node --version).TrimStart('v'))
    if ($nodeVersion -lt [version]'22.12.0') { throw "Node.js 22.12+ is required. Found $nodeVersion." }
    $vite = Join-Path $root 'node_modules\vite\bin\vite.js'
    if (-not (Test-Path -LiteralPath $vite -PathType Leaf)) { throw 'Frontend dependencies are missing. Run npm.cmd ci in the project folder.' }
    $python = Join-Path $root '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Python .venv is missing. Run python -m venv .venv, then .\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt.' }
    return @{ Node = $node; Vite = $vite; Python = $python }
}

function Test-Api([string]$BaseUrl) {
    try {
        $health = Invoke-RestMethod -Uri "$BaseUrl/api/health" -TimeoutSec 2
        $health.status -eq 'ready' -and [bool]$health.engine_revision
    } catch { $false }
}

function Test-Preview {
    try {
        $page = Invoke-WebRequest -Uri "$webUrl/" -UseBasicParsing -TimeoutSec 2
        $page.StatusCode -eq 200 -and $page.Content -match '<title>SpatialOmics Studio</title>' -and (Test-Api $webUrl)
    } catch { $false }
}

function Start-StudioChild([string]$Name, [string]$Executable, [string]$Arguments) {
    # cmd owns the redirected handles inside the scheduled task. Expanding paths
    # through environment entries keeps spaces and cmd metacharacters quoted.
    $env:STUDIO_CHILD_EXE = $Executable
    $env:STUDIO_CHILD_OUT = Join-Path $runDir "$Name.stdout.log"
    $env:STUDIO_CHILD_ERR = Join-Path $runDir "$Name.stderr.log"
    $cmdArguments = '/d /s /v:off /c ""%STUDIO_CHILD_EXE%" {0} 1>"%STUDIO_CHILD_OUT%" 2>"%STUDIO_CHILD_ERR%""' -f $Arguments
    $child = Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList $cmdArguments -WorkingDirectory $root -WindowStyle Hidden -PassThru
    Write-StudioLog "Started $Name (PID $($child.Id))."
    return $child
}

function Stop-StudioChild($Child) {
    if ($null -eq $Child -or $Child.HasExited) { return }
    # Stop only the tree owned by this run, including the Windows venv launcher.
    & "$env:SystemRoot\System32\taskkill.exe" /PID $Child.Id /T /F 2>&1 | ForEach-Object { Write-StudioLog "$_" }
}

function Assert-ChildAlive($Child, [string]$Name) {
    if ($Child.HasExited) { throw "$Name exited with code $($Child.ExitCode). See $Name.stderr.log and $Name.stdout.log in $runDir." }
}

function Invoke-StudioSupervisor {
    $api = $preview = $build = $null
    $stopRequest = Join-Path $runDir 'stop.request'
    $failed = $false
    try {
        Write-StudioLog "Scheduled supervisor PID $PID."
        Assert-PortsFree
        $deps = Assert-Dependencies
        if (-not (Test-Path -LiteralPath (Join-Path $root 'dist\index.html') -PathType Leaf)) {
            $npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
            if (-not $npm) { throw 'npm.cmd was not found. Install the Node.js distribution that includes npm.' }
            Write-StudioLog 'Production build is missing. Running npm.cmd run build.'
            $build = Start-StudioChild 'build' $npm 'run build'
            while (-not $build.WaitForExit(300)) {
                if (Test-Path -LiteralPath $stopRequest) { return }
            }
            if ($build.ExitCode -ne 0) { throw "Production build failed ($($build.ExitCode)). See build logs in $runDir." }
        }
        if (Test-Path -LiteralPath $stopRequest) { return }
        $env:STUDIO_API_TARGET = $apiUrl
        $env:PYTHONUNBUFFERED = '1'
        $api = Start-StudioChild 'api' $deps.Python '-m uvicorn backend.main:app --host 127.0.0.1 --port 8000'
        $deadline = [DateTime]::UtcNow.AddSeconds(50)
        while ($true) {
            if (Test-Path -LiteralPath $stopRequest) { return }
            Assert-ChildAlive $api 'api'
            if (Test-Api $apiUrl) { break }
            if ([DateTime]::UtcNow -gt $deadline) { throw "FastAPI health check timed out: $apiUrl/api/health. See API logs in $runDir." }
            Start-Sleep -Milliseconds 300
        }
        $env:STUDIO_CHILD_VITE = $deps.Vite
        $preview = Start-StudioChild 'preview' $deps.Node '"%STUDIO_CHILD_VITE%" preview --host 127.0.0.1 --port 4195 --strictPort --configLoader native'
        $deadline = [DateTime]::UtcNow.AddSeconds(25)
        while ($true) {
            if (Test-Path -LiteralPath $stopRequest) { return }
            Assert-ChildAlive $api 'api'
            Assert-ChildAlive $preview 'preview'
            if (Test-Preview) { break }
            if ([DateTime]::UtcNow -gt $deadline) { throw "Preview or API proxy health check timed out: $webUrl/. See preview logs in $runDir." }
            Start-Sleep -Milliseconds 300
        }
        Write-StudioLog "Ready: $webUrl/ (API direct and proxied)."
        New-Item -ItemType File -Path (Join-Path $runDir 'ready') | Out-Null
        while (-not (Test-Path -LiteralPath $stopRequest)) {
            Assert-ChildAlive $api 'api'
            Assert-ChildAlive $preview 'preview'
            Start-Sleep -Milliseconds 500
        }
    } catch {
        $failed = $true
        Write-StudioLog $_.Exception.Message
        Set-Content -LiteralPath (Join-Path $runDir 'error.txt') -Value $_.Exception.Message
    } finally {
        try { Stop-StudioChild $preview } finally {
            try { Stop-StudioChild $api } finally { Stop-StudioChild $build }
        }
        Write-StudioLog 'Supervisor exited.'
    }
    if ($failed) { exit 1 }
}

function Wait-StudioReady([string]$Directory) {
    $deadline = [DateTime]::UtcNow.AddSeconds(180)
    $errorPath = Join-Path $Directory 'error.txt'
    $readyPath = Join-Path $Directory 'ready'
    $grace = [DateTime]::UtcNow.AddSeconds(5)
    while ([DateTime]::UtcNow -lt $deadline) {
        if (Test-Path -LiteralPath $errorPath) { throw (Get-Content -LiteralPath $errorPath -Raw).Trim() }
        if ([DateTime]::UtcNow -gt $grace -and -not (Test-TaskRunning)) {
            $result = (Get-ScheduledTaskInfo -TaskName $taskName).LastTaskResult
            throw "The Windows task exited before Studio was ready (task result $result). See $Directory."
        }
        if ((Test-Path -LiteralPath $readyPath) -and (Test-TaskRunning) -and (Test-Api $apiUrl) -and (Test-Preview)) { return }
        Start-Sleep -Milliseconds 400
    }
    throw "Startup is taking longer than 180 seconds. See $Directory. Use Stop before retrying if the task is still running."
}

function Start-Studio {
    if (Test-TaskRunning) {
        $directory = Get-RunDirectory
        if (-not $directory) { throw 'The Windows task is already running but has no recorded log directory.' }
        Write-Host 'Studio is already running or starting. Checking its health.'
    } else {
        Assert-PortsFree
        Assert-Dependencies | Out-Null
        $id = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
        $directory = Join-Path $runtime $id
        New-Item -ItemType Directory -Path $directory | Out-Null
        Set-Content -LiteralPath $latestPath -Value $id
        Add-Content -LiteralPath (Join-Path $directory 'launcher.log') -Value "[$(Get-Date -Format o)] Launch requested by PID $PID."
        $actionArgs = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Action Serve' -f $PSCommandPath
        $scheduledAction = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument $actionArgs -WorkingDirectory $root
        $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
        try {
            Register-ScheduledTask -TaskName $taskName -Action $scheduledAction -Principal $principal -Settings $settings -Description 'Local SpatialOmics Studio preview for this checkout. On demand, loopback only.' -Force | Out-Null
            Start-ScheduledTask -TaskName $taskName
        } catch {
            Add-Content -LiteralPath (Join-Path $directory 'launcher.log') -Value $_.Exception.Message
            throw "Windows Task Scheduler could not start Studio. $($_.Exception.Message)"
        }
    }
    Wait-StudioReady $directory
    Write-Host "SpatialOmics Studio is ready at $webUrl/"
    Write-Host "Logs: $directory"
    if (-not $NoBrowser) {
        try { Start-Process "$webUrl/" } catch { Write-Warning "Could not open the default browser. Open $webUrl/ manually." }
    }
}

function Stop-Studio {
    if (-not (Test-TaskRunning)) { Write-Host 'No managed Studio service is running.'; return }
    $directory = Get-RunDirectory
    if (-not $directory) { throw 'No active Studio run directory was found. Check the Windows task and its logs.' }
    New-Item -ItemType File -Path (Join-Path $directory 'stop.request') -Force | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    while (Test-TaskRunning) {
        if ([DateTime]::UtcNow -gt $deadline) { throw "Studio has not stopped yet. See $directory." }
        Start-Sleep -Milliseconds 350
    }
    Write-Host "SpatialOmics Studio stopped. Logs: $directory"
    if (@(Get-StudioPortListeners).Count) { Write-Warning 'A fixed port is still in use. Read the logs before restarting.' }
}

if ($Action -eq 'Serve') {
    $runDir = Get-RunDirectory
    if (-not $runDir -or -not (Test-Path -LiteralPath $runDir -PathType Container)) { exit 1 }
    Invoke-StudioSupervisor
    exit 0
}

$mutex = [Threading.Mutex]::new($false, "Local\$taskName")
$locked = $false
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'Another Studio launcher is already handling a command. Wait for it to finish.' }
    New-Item -ItemType Directory -Path $runtime -Force | Out-Null
    switch ($Action) {
        Start { Start-Studio }
        Stop { Stop-Studio }
        Restart { Stop-Studio; Start-Studio }
        Status {
            Write-Host "Windows task: $taskName ($((Get-Task).State))"
            Write-Host "Preview and its API proxy healthy: $(Test-Preview)"
            Write-Host "FastAPI healthy: $(Test-Api $apiUrl)"
            Write-Host "Logs: $(Get-RunDirectory)"
        }
    }
} catch {
    $message = $_.Exception.Message
    if (Test-Path -LiteralPath $runtime -PathType Container) {
        Add-Content -LiteralPath (Join-Path $runtime 'control.log') -Value "[$(Get-Date -Format o)] ${Action}: $message" -ErrorAction SilentlyContinue
    }
    [Console]::Error.WriteLine($message)
    [Console]::Error.WriteLine("Logs: $runtime")
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
