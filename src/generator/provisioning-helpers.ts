// This exact helper is dot-sourced by the initial runner, retries and the
// Chrome script. Keep it compatible with Windows PowerShell 5.1 / .NET 4.8.
export const provisioningHelpers = String.raw`param([string]$BmsRootPath = 'C:\SandboxToolbox')
$script:BmsRoot = $BmsRootPath
$script:BmsLogs = Join-Path $BmsRootPath 'Logs'
$script:BmsStateDirectory = Join-Path $BmsRootPath 'State'
$script:BmsOperationDirectory = Join-Path $BmsRootPath 'Operations'
$script:BmsLockDirectory = Join-Path $BmsRootPath 'Locks'
$script:BmsHelpers = Join-Path $BmsRootPath 'ProvisioningHelpers.ps1'
$script:BmsStepId = ''
$script:BmsStepName = ''
$script:BmsStepStarted = [DateTime]::UtcNow
$script:BmsLastProgress = [DateTime]::MinValue
$script:BmsLastLoggedPhase = ''

function Write-BmsLog {
  param([string]$Message)
  $line = "[{0}] {1}{2}" -f (Get-Date -Format 'HH:mm:ss'), $Message, [Environment]::NewLine
  $path = Join-Path $script:BmsLogs 'BuildMySandbox.log'
  # A retry may run beside another app. Serialize short append operations.
  $mutex = New-Object System.Threading.Mutex($false, 'Local\BuildMySandbox.Log')
  $held = $false
  try {
    try { $held = $mutex.WaitOne(5000) } catch [System.Threading.AbandonedMutexException] { $held = $true }
    if ($held) { [IO.File]::AppendAllText($path, $line, [Text.Encoding]::UTF8) }
  } finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
  }
}

function Initialize-BmsStep {
  param([string]$Id, [string]$Name, [string]$StartedUtc = '')
  $script:BmsStepId = $Id
  $script:BmsStepName = $Name
  $script:BmsStepStarted = if ($StartedUtc) { [DateTime]::Parse($StartedUtc).ToUniversalTime() } else { [DateTime]::UtcNow }
  $script:BmsLastProgress = [DateTime]::MinValue
  $script:BmsLastLoggedPhase = ''
  $env:BMS_STEP_ID = $Id
  $env:BMS_STEP_NAME = $Name
  $env:BMS_STEP_STARTED = $script:BmsStepStarted.ToString('o')
  $env:BMS_PROVISIONING_HELPER = $script:BmsHelpers
  $env:BMS_ROOT_PATH = $script:BmsRoot
}

function Read-BmsJsonFile {
  param([string]$Path)
  # Atomic replacement must stay possible while the Toolbox reads progress.
  $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
  $reader = New-Object IO.StreamReader($stream, [Text.Encoding]::UTF8, $true)
  try { return ($reader.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop) }
  finally { $reader.Dispose(); $stream.Dispose() }
}

function Write-BmsJsonFile {
  param([string]$Path, $Value)
  $temporary = $Path + '.' + $PID + '.tmp'
  try {
    [IO.File]::WriteAllText($temporary, ($Value | ConvertTo-Json -Compress), [Text.Encoding]::UTF8)
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
      try {
        # PowerShell 5.1 coerces $null to an empty string for this .NET string
        # parameter. Pass a true null so File.Replace creates no backup file.
        if (Test-Path -LiteralPath $Path) { [IO.File]::Replace($temporary, $Path, [System.Management.Automation.Language.NullString]::Value) }
        else { [IO.File]::Move($temporary, $Path) }
        return
      } catch [IO.IOException] {
        if ($attempt -eq 4) { throw }
        Start-Sleep -Milliseconds 50
      }
    }
  } finally { Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue }
}

function Write-BmsState {
  param(
    [string]$Status,
    [string]$Message = '',
    [string]$Phase = '',
    [long]$BytesReceived = 0,
    [long]$TotalBytes = -1,
    [switch]$Force
  )
  if (-not $script:BmsStepId) { return }
  $now = [DateTime]::UtcNow
  if (-not $Force -and ($now - $script:BmsLastProgress).TotalSeconds -lt 1) { return }
  $script:BmsLastProgress = $now
  $entry = [ordered]@{
    Name = $script:BmsStepName
    Status = $Status
    Message = $Message
    Phase = $Phase
    BytesReceived = $BytesReceived
    TotalBytes = $TotalBytes
    StartedUtc = $script:BmsStepStarted.ToString('o')
    UpdatedUtc = $now.ToString('o')
  }
  $path = Join-Path $script:BmsStateDirectory ($script:BmsStepId + '.json')
  Write-BmsJsonFile -Path $path -Value $entry

  # Keep the existing human-readable log, without appending every byte update.
  $phaseKey = $Status + ':' + $Phase
  if ($Force -or $phaseKey -ne $script:BmsLastLoggedPhase) {
    $script:BmsLastLoggedPhase = $phaseKey
    $safeMessage = ($Message -replace '[\r\n|]+', ' ')
    $safeName = ($script:BmsStepName -replace '[\r\n|]+', ' ')
    $stateLine = "$safeName|$Status|$Phase $safeMessage" + [Environment]::NewLine
    $mutex = New-Object System.Threading.Mutex($false, 'Local\BuildMySandbox.StateLog')
    $held = $false
    try {
      try { $held = $mutex.WaitOne(5000) } catch [System.Threading.AbandonedMutexException] { $held = $true }
      if ($held) { [IO.File]::AppendAllText((Join-Path $script:BmsLogs 'ProvisioningState.log'), $stateLine, [Text.Encoding]::UTF8) }
    } finally {
      if ($held) { $mutex.ReleaseMutex() }
      $mutex.Dispose()
    }
  }
}

function Get-BmsActiveOperations {
  param([string]$Id)
  foreach ($file in @(Get-ChildItem -LiteralPath $script:BmsOperationDirectory -Filter ($Id + '-*.json') -ErrorAction SilentlyContinue)) {
    try {
      $operation = Read-BmsJsonFile -Path $file.FullName
      $process = Get-Process -Id ([int]$operation.ProcessId) -ErrorAction SilentlyContinue
      # Compare the start time as well as the PID, which Windows can reuse.
      if ($process -and [string]$process.StartTime.ToUniversalTime().Ticks -eq [string]$operation.StartTicks) {
        $operation
      } else {
        Remove-Item -LiteralPath $file.FullName -Force -ErrorAction SilentlyContinue
      }
    } catch {
      # An unreadable marker is conservatively treated as active. A fresh
      # Sandbox clears these markers; don't launch another installer blindly.
      [pscustomobject]@{ ProcessId = 0; Description = 'Previous installer state could not be read.' }
    }
  }
}

function Test-BmsStepLocked {
  param([string]$Id)
  $path = Join-Path $script:BmsLockDirectory ($Id + '.lock')
  try {
    $handle = [IO.File]::Open($path, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    $handle.Dispose()
    return $false
  } catch { return $true }
}

function Invoke-BmsStep {
  param([string]$Id, [string]$Name, [scriptblock]$Action)
  $lock = $null
  try {
    $lock = [IO.File]::Open((Join-Path $script:BmsLockDirectory ($Id + '.lock')), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  } catch {
    Write-BmsLog "SKIPPED: $Name already has an active provisioning attempt."
    return
  }
  try {
    Initialize-BmsStep -Id $Id -Name $Name
    $active = @(Get-BmsActiveOperations -Id $Id)
    if ($active.Count -gt 0) {
      Write-BmsState -Status 'FAILED' -Message 'A previous installer is still running. Wait for it to finish before retrying.' -Force
      return
    }
    Write-BmsState -Status 'INSTALLING' -Phase 'Starting' -Force
    Write-BmsLog "START: $Name"
    try {
      & $Action
      $elapsed = [TimeSpan]::FromSeconds([Math]::Floor(([DateTime]::UtcNow - $script:BmsStepStarted).TotalSeconds))
      Write-BmsState -Status 'READY' -Message ("Completed in {0:mm\:ss}." -f $elapsed) -Force
      Write-BmsLog "READY: $Name"
    } catch {
      $message = $_.Exception.Message
      # A child such as Chrome can report a more specific download/installer
      # error than its outer worker's exit code. Preserve that attempt's error.
      try {
        $reported = Read-BmsJsonFile -Path (Join-Path $script:BmsStateDirectory ($Id + '.json'))
        if ($reported.Status -eq 'FAILED' -and $reported.Message -and $reported.StartedUtc -eq $script:BmsStepStarted.ToString('o')) {
          $message = [string]$reported.Message
        }
      } catch {}
      Write-BmsState -Status 'FAILED' -Message $message -Force
      Write-BmsLog "FAILED: $Name - $message"
    }
  } finally {
    if ($lock) { $lock.Dispose() }
  }
}

function Download-File {
  param(
    [string]$Url,
    [string]$Output,
    [string]$Description,
    [int]$ConnectTimeoutSeconds = 30,
    [int]$StallTimeoutSeconds = 60,
    [int]$TotalTimeoutSeconds = 900
  )
  Write-BmsLog "DOWNLOAD: $Description from $Url"
  Write-BmsState -Status 'INSTALLING' -Phase 'Connecting' -Force
  $partial = $Output + '.' + $PID + '.part'
  $request = $null
  $response = $null
  $inputStream = $null
  $outputStream = $null
  $clock = [Diagnostics.Stopwatch]::StartNew()
  try {
    $request = [Net.HttpWebRequest]::Create($Url)
    $request.UserAgent = 'BuildMySandbox/1.0'
    $request.AllowAutoRedirect = $true
    $request.MaximumAutomaticRedirections = 10
    $request.Headers['Accept-Encoding'] = 'identity'
    $request.Timeout = $ConnectTimeoutSeconds * 1000
    $request.ReadWriteTimeout = $StallTimeoutSeconds * 1000
    $pendingResponse = $request.BeginGetResponse($null, $null)
    $responseWait = $pendingResponse.AsyncWaitHandle
    try {
      while (-not $responseWait.WaitOne(250)) {
        if ($clock.Elapsed.TotalSeconds -ge $ConnectTimeoutSeconds) { throw "Connection timed out after $ConnectTimeoutSeconds seconds." }
        if ($clock.Elapsed.TotalSeconds -ge $TotalTimeoutSeconds) { throw "Download exceeded $TotalTimeoutSeconds seconds." }
        Write-BmsState -Status 'INSTALLING' -Phase 'Connecting'
      }
      $response = $request.EndGetResponse($pendingResponse)
    } finally { $responseWait.Close() }
    if ([string]$response.ContentType -match '(?i)^text/html') { throw 'The download server returned a web page instead of an installer.' }
    $total = [long]$response.ContentLength
    if ($total -le 0) { $total = -1 }
    $received = [long]0
    $lastData = $clock.Elapsed.TotalSeconds
    $buffer = New-Object byte[] 65536
    $inputStream = $response.GetResponseStream()
    $outputStream = [IO.File]::Open($partial, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::Read)
    Write-BmsState -Status 'INSTALLING' -Phase 'Downloading' -TotalBytes $total -Force
    while ($true) {
      $pendingRead = $inputStream.BeginRead($buffer, 0, $buffer.Length, $null, $null)
      $readWait = $pendingRead.AsyncWaitHandle
      try {
        while (-not $readWait.WaitOne(250)) {
          if ($clock.Elapsed.TotalSeconds -ge $TotalTimeoutSeconds) { throw "Download exceeded $TotalTimeoutSeconds seconds." }
          if (($clock.Elapsed.TotalSeconds - $lastData) -ge $StallTimeoutSeconds) { throw "Download stalled: no data received for $StallTimeoutSeconds seconds." }
          Write-BmsState -Status 'INSTALLING' -Phase 'Downloading' -BytesReceived $received -TotalBytes $total
        }
        $count = $inputStream.EndRead($pendingRead)
      } finally { $readWait.Close() }
      if ($count -eq 0) { break }
      $outputStream.Write($buffer, 0, $count)
      $received += $count
      $lastData = $clock.Elapsed.TotalSeconds
      if ($clock.Elapsed.TotalSeconds -ge $TotalTimeoutSeconds) { throw "Download exceeded $TotalTimeoutSeconds seconds." }
      Write-BmsState -Status 'INSTALLING' -Phase 'Downloading' -BytesReceived $received -TotalBytes $total
    }
    $outputStream.Dispose()
    $outputStream = $null
    if ($received -le 0) { throw 'Downloaded file is empty.' }
    if ($total -gt 0 -and $received -ne $total) { throw "Incomplete download: received $received of $total bytes." }
    Move-Item -LiteralPath $partial -Destination $Output -Force -ErrorAction Stop
    Write-BmsState -Status 'INSTALLING' -Phase 'Downloaded' -BytesReceived $received -TotalBytes $total -Force
    Write-BmsLog "DOWNLOADED: $Description ($received bytes)"
  } finally {
    if ($request) { $request.Abort() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($outputStream) { $outputStream.Dispose() }
    if ($response) { $response.Dispose() }
    Remove-Item -LiteralPath $partial -Force -ErrorAction SilentlyContinue
    $clock.Stop()
  }
}

function Invoke-BmsProcess {
  param(
    [string]$FilePath,
    [string]$Arguments = '',
    [string]$Phase = 'Installing',
    [int]$TimeoutSeconds = 900,
    [int[]]$SuccessCodes = @(0, 3010),
    [switch]$ChildReportsProgress
  )
  if (-not $ChildReportsProgress) { Write-BmsState -Status 'INSTALLING' -Phase $Phase -Force }
  # Keep Start-Process -Wait inside our own worker: on Windows it waits for the
  # process tree, including bootstrapper children after the launcher exits.
  # Only the worker is timed/recorded; no global installer processes are killed.
  $workerCode = @'
$ErrorActionPreference = 'Stop'
try {
  $launch = $env:BMS_LAUNCH_SPEC | ConvertFrom-Json
  $parameters = @{ FilePath = [string]$launch.FilePath; WindowStyle = 'Hidden'; Wait = $true; PassThru = $true; ErrorAction = 'Stop' }
  if (-not [string]::IsNullOrWhiteSpace([string]$launch.Arguments)) { $parameters.ArgumentList = [string]$launch.Arguments }
  $installer = Start-Process @parameters
  if ($null -eq $installer.ExitCode) { throw 'The installer did not return an exit code.' }
  exit ([int]$installer.ExitCode)
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
'@
  $startInfo = New-Object Diagnostics.ProcessStartInfo
  $startInfo.FileName = 'powershell.exe'
  $startInfo.Arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($workerCode))
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.EnvironmentVariables['BMS_LAUNCH_SPEC'] = (@{ FilePath = $FilePath; Arguments = $Arguments } | ConvertTo-Json -Compress)
  $process = New-Object Diagnostics.Process
  $process.StartInfo = $startInfo
  if (-not $process.Start()) { throw 'The installer worker could not be started.' }
  $marker = Join-Path $script:BmsOperationDirectory ($script:BmsStepId + '-' + $process.Id + '.json')
  $record = [ordered]@{ ProcessId = $process.Id; StartTicks = [string]$process.StartTime.ToUniversalTime().Ticks; Description = $Phase }
  Write-BmsJsonFile -Path $marker -Value $record
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $completed = $false
  try {
    while (-not $process.WaitForExit(500)) {
      if ($clock.Elapsed.TotalSeconds -ge $TimeoutSeconds) {
        throw "$Phase did not finish within $TimeoutSeconds seconds. The process was left running. Retry becomes available after it exits."
      }
      if (-not $ChildReportsProgress) { Write-BmsState -Status 'INSTALLING' -Phase $Phase }
    }
    $completed = $true
    $process.Refresh()
    if ($process.ExitCode -notin $SuccessCodes) { throw "$Phase failed with exit code $($process.ExitCode)." }
    if ($process.ExitCode -eq 3010) { Write-BmsLog 'Installer completed with restart requested (3010); no automatic restart was performed.' }
  } finally {
    # Never kill unrelated installers. A live timed-out process retains its
    # identity marker, so another attempt cannot run until it actually exits.
    if ($completed) { Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue }
    $clock.Stop()
    $process.Dispose()
  }
}

function Invoke-BmsCommand {
  param([string]$Code, [string]$Phase, [int]$TimeoutSeconds = 900, [int[]]$SuccessCodes = @(0), [switch]$ChildReportsProgress)
  $path = Join-Path $script:BmsRoot ('Step-' + $script:BmsStepId + '-' + [Guid]::NewGuid().ToString('N') + '.ps1')
  $prefix = '$ErrorActionPreference = ''Stop''' + [Environment]::NewLine
  $prefix += '. $env:BMS_PROVISIONING_HELPER -BmsRootPath $env:BMS_ROOT_PATH' + [Environment]::NewLine
  $prefix += 'Initialize-BmsStep -Id $env:BMS_STEP_ID -Name $env:BMS_STEP_NAME -StartedUtc $env:BMS_STEP_STARTED' + [Environment]::NewLine
  [IO.File]::WriteAllText($path, $prefix + $Code, [Text.Encoding]::UTF8)
  try {
    Invoke-BmsProcess -FilePath 'powershell.exe' -Arguments ('-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $path + '"') -Phase $Phase -TimeoutSeconds $TimeoutSeconds -SuccessCodes $SuccessCodes -ChildReportsProgress:$ChildReportsProgress
  } finally {
    if (@(Get-BmsActiveOperations -Id $script:BmsStepId).Count -eq 0) { Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue }
  }
}

function Expand-Zip {
  param([string]$ZipPath, [string]$DestinationPath)
  if (Test-Path -LiteralPath $DestinationPath) { Remove-Item -LiteralPath $DestinationPath -Recurse -Force }
  New-Item -Path $DestinationPath -ItemType Directory -Force | Out-Null
  Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
  [IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $DestinationPath)
}
`;
