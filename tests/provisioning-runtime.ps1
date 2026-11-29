param(
    [string]$Helpers = (Join-Path $PSScriptRoot '..\validation-output\powershell\single-cmtrace\helpers.ps1'),
    [string]$DnsRunner = (Join-Path $PSScriptRoot '..\validation-output\powershell\all-apps-all-options\runner.ps1')
)
$ErrorActionPreference = 'Stop'
$passed = 0
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('bms-runtime-' + [Guid]::NewGuid().ToString('N'))
$testWorkers = @()
$serverJobs = @()

function Assert-Check {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw "FAILED: $Message" }
    $script:passed++
    Write-Host "PASS: $Message"
}

function Start-HttpFixture {
    param([string]$Mode)
    $ready = Join-Path $testRoot ($Mode + '-port.txt')
    $job = Start-Job -ArgumentList $Mode, $ready -ScriptBlock {
        param($Mode, $Ready)
        $ErrorActionPreference = 'Stop'
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
        $client = $null
        try {
            $listener.Start()
            [IO.File]::WriteAllText($Ready, [string]$listener.LocalEndpoint.Port)
            $client = $listener.AcceptTcpClient()
            $stream = $client.GetStream()
            $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
            try {
                while ($reader.ReadLine()) {}
            } finally { $reader.Dispose() }
            if ($Mode -eq 'headers') { Start-Sleep -Seconds 6; return }
            $crlf = [string][char]13 + [char]10
            $headers = @('HTTP/1.1 200 OK', 'Content-Type: application/octet-stream', 'Connection: close')
            switch ($Mode) {
                'known' { $headers += 'Content-Length: 4' }
                'truncated' { $headers += 'Content-Length: 8' }
                'stall' { $headers += 'Content-Length: 4' }
                'total' { $headers += 'Content-Length: 600' }
                '404' { $headers[0] = 'HTTP/1.1 404 Not Found'; $headers += 'Content-Length: 0' }
            }
            $headerBytes = [Text.Encoding]::ASCII.GetBytes(($headers -join $crlf) + $crlf + $crlf)
            $stream.Write($headerBytes, 0, $headerBytes.Length)
            $stream.Flush()
            if ($Mode -eq '404') { return }
            if ($Mode -eq 'stall') {
                $stream.WriteByte(66); $stream.Flush()
                Start-Sleep -Seconds 6
                return
            }
            if ($Mode -eq 'total') {
                for ($i = 0; $i -lt 30; $i++) {
                    $stream.WriteByte(66); $stream.Flush()
                    Start-Sleep -Milliseconds 200
                }
                return
            }
            $bytes = [Text.Encoding]::ASCII.GetBytes('BMS!')
            $stream.Write($bytes, 0, $bytes.Length)
            $stream.Flush()
        } finally {
            if ($client) { $client.Dispose() }
            $listener.Stop()
        }
    }
    $script:serverJobs += $job
    $deadline = [DateTime]::UtcNow.AddSeconds(15)
    $port = 0
    do {
        if (Test-Path -LiteralPath $ready) {
            [void][int]::TryParse([IO.File]::ReadAllText($ready), [ref]$port)
        }
        if ($port -gt 0) { return @{ Job = $job; Url = "http://127.0.0.1:$port/" } }
        if ($job.State -eq 'Failed') { Receive-Job $job; throw 'Loopback fixture failed to start.' }
        Start-Sleep -Milliseconds 50
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Loopback fixture did not become ready.'
}

try {
    foreach ($folder in @('', 'Logs', 'State', 'Operations', 'Locks', 'Downloads')) {
        New-Item -Path (Join-Path $testRoot $folder) -ItemType Directory -Force | Out-Null
    }
    Copy-Item -LiteralPath $Helpers -Destination (Join-Path $testRoot 'ProvisioningHelpers.ps1')
    . $Helpers -BmsRootPath $testRoot

    Add-Type -AssemblyName PresentationCore
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BmsRuntimeTestIconNative {
    [DllImport("shell32.dll", EntryPoint = "ExtractIconExW", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    public static extern uint ExtractIconEx(string fileName, int iconIndex, out IntPtr largeIcon, out IntPtr smallIcon, uint count);

    [DllImport("user32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool DestroyIcon(IntPtr icon);
}
'@
    $iconPath = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\public\favicon.ico'))
    $iconBytes = [IO.File]::ReadAllBytes($iconPath)
    $largeIcon = [IntPtr]::Zero
    $smallIcon = [IntPtr]::Zero
    try {
        $extracted = [BmsRuntimeTestIconNative]::ExtractIconEx($iconPath, 0, [ref]$largeIcon, [ref]$smallIcon, 1)
        Assert-Check ($extracted -gt 0 -and $extracted -ne [uint32]::MaxValue -and $largeIcon -ne [IntPtr]::Zero -and $smallIcon -ne [IntPtr]::Zero) 'original site ICO yields valid large and small Windows Shell icons'
    } finally {
        if ($largeIcon -ne [IntPtr]::Zero) { [void][BmsRuntimeTestIconNative]::DestroyIcon($largeIcon) }
        if ($smallIcon -ne [IntPtr]::Zero -and $smallIcon -ne $largeIcon) { [void][BmsRuntimeTestIconNative]::DestroyIcon($smallIcon) }
    }
    $wpfStream = [IO.MemoryStream]::new($iconBytes)
    try {
        $frame = [Windows.Media.Imaging.BitmapFrame]::Create($wpfStream, [Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat, [Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
        $frame.Freeze()
        Assert-Check ($frame.PixelWidth -eq 200 -and $frame.PixelHeight -eq 200) 'original site ICO decodes as a 200x200 WPF window icon'
    } finally { $wpfStream.Dispose() }

    # Extract only the generated functions; never run the runner or touch host DNS.
    & {
        $tokens = $null
        $parseErrors = $null
        $runnerAst = [System.Management.Automation.Language.Parser]::ParseFile($DnsRunner, [ref]$tokens, [ref]$parseErrors)
        if ($parseErrors.Count) { throw ('DNS fixture parse failed: ' + ($parseErrors.Message -join '; ')) }
        $definitions = @($runnerAst.FindAll({
            param($node)
            $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
                $node.Name -in @('Test-MicrosoftDnsProbe', 'Invoke-DnsRecovery')
        }, $true))
        if ($definitions.Count -ne 2) { throw 'DNS fixture must contain both recovery functions.' }
        foreach ($definition in $definitions) { . ([scriptblock]::Create($definition.Extent.Text)) }

        # Child-scope mocks disappear after this block, including native-command guards.
        $dnsEvents = [System.Collections.Generic.List[string]]::new()
        function Write-BmsState { param($Status, $Phase, [switch]$Force) }
        function Get-NetAdapter {
            [CmdletBinding()] param()
            [pscustomobject]@{ Status = 'Up'; ifIndex = 42 }
        }
        function Set-DnsClientServerAddress {
            [CmdletBinding()] param([int]$InterfaceIndex, [string[]]$ServerAddresses)
            $dnsEvents.Add(('set:{0}:{1}' -f $InterfaceIndex, ($ServerAddresses -join ',')))
        }
        function Resolve-DnsName {
            [CmdletBinding()] param([string]$Name, [string]$Type, [switch]$QuickTimeout)
            $dnsEvents.Add('probe:' + $Name)
            [pscustomobject]@{ IPAddress = '192.0.2.1' }
        }
        function ipconfig {
            param([string]$Argument)
            if ($Argument -ne '/flushdns') { throw 'Unexpected ipconfig argument.' }
            $dnsEvents.Add('flush')
        }
        function netsh.exe { throw 'Unexpected DNS fallback in the mocked test.' }
        function Start-Sleep { throw 'The mocked DNS probe must succeed immediately.' }

        Invoke-DnsRecovery
        Assert-Check (($dnsEvents -join '|') -eq 'set:42:8.8.8.8|flush|probe:www.microsoft.com') 'explicit DNS recovery applies 8.8.8.8 before a probe that already succeeds'
    }

    foreach ($mode in @('known', 'unknown', '404', 'truncated', 'headers', 'stall', 'total')) {
        Initialize-BmsStep -Id $mode -Name $mode
        $fixture = Start-HttpFixture -Mode $mode
        $output = Join-Path $testRoot ($mode + '.bin')
        $failure = ''
        $failureRecord = $null
        $timer = [Diagnostics.Stopwatch]::StartNew()
        try {
            Download-File -Url $fixture.Url -Output $output -Description $mode -ConnectTimeoutSeconds 1 -StallTimeoutSeconds 1 -TotalTimeoutSeconds 2
        } catch {
            $failure = $_.Exception.Message
            $failureRecord = $_
        }
        finally {
            $timer.Stop()
            $fixtureState = $fixture.Job.State
            Stop-Job -Job $fixture.Job
            if ($failureRecord) {
                Write-Host ("Fixture {0}: state={1}, elapsed={2:N3}s, error={3}" -f $mode, $fixtureState, $timer.Elapsed.TotalSeconds, $failure)
                Write-Host $failureRecord.Exception.ToString()
                Write-Host $failureRecord.InvocationInfo.PositionMessage
                Write-Host $failureRecord.ScriptStackTrace
                Receive-Job -Job $fixture.Job -Keep -ErrorAction Continue 2>&1 | ForEach-Object { Write-Host ("Fixture job output: " + [string]$_) }
                foreach ($childJob in $fixture.Job.ChildJobs) {
                    foreach ($jobError in $childJob.Error) { Write-Host ("Fixture job error: " + [string]$jobError) }
                }
            }
        }
        if ($mode -in @('known', 'unknown')) {
            Assert-Check (-not $failure) "$mode-length download succeeds. Actual error: $failure"
            Assert-Check ([IO.File]::ReadAllText($output) -eq 'BMS!') "$mode-length content is complete"
            $state = Read-BmsJsonFile -Path (Join-Path $testRoot ('State\' + $mode + '.json'))
            $expectedLength = if ($mode -eq 'known') { 4 } else { -1 }
            Assert-Check ($state.TotalBytes -eq $expectedLength) "$mode-length progress does not invent Content-Length"
        } else {
            Assert-Check ([bool]$failure) "$mode download fails"
            Assert-Check (-not (Test-Path -LiteralPath $output)) "$mode failure cannot become a completed installer"
            Assert-Check (@(Get-ChildItem -LiteralPath $testRoot -Filter '*.part').Count -eq 0) "$mode partial download is removed"
            if ($mode -in @('headers', 'stall', 'total')) {
                Assert-Check ($timer.Elapsed.TotalSeconds -lt 5) "$mode deadline is bounded"
                $expected = @{ headers = 'Connection timed out'; stall = 'Download stalled'; total = 'Download exceeded' }[$mode]
                Assert-Check ($failure.Contains($expected)) "$mode reports the correct timeout reason"
            }
        }
    }

    Initialize-BmsStep -Id 'atomic' -Name 'Atomic state'
    Write-BmsState -Status 'INSTALLING' -Phase 'Starting' -Force
    $statePath = Join-Path $testRoot 'State\atomic.json'
    $readHandle = [IO.File]::Open($statePath, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try { Write-BmsState -Status 'INSTALLING' -Phase 'Downloading' -BytesReceived 4 -TotalBytes 4 -Force }
    finally { $readHandle.Dispose() }
    Assert-Check ((Read-BmsJsonFile -Path $statePath).BytesReceived -eq 4) 'state replaces atomically while the UI holds a read handle'

    foreach ($code in @(0, 3010)) {
        Initialize-BmsStep -Id ('exit-' + $code) -Name ('Exit ' + $code)
        Invoke-BmsProcess -FilePath $env:ComSpec -Arguments ("/d /c exit $code") -TimeoutSeconds 15
        Assert-Check (@(Get-BmsActiveOperations -Id ('exit-' + $code)).Count -eq 0) "instant exit $code succeeds without stale markers"
    }
    Initialize-BmsStep -Id 'exit-bad' -Name 'Exit failure'
    $failure = ''
    try { Invoke-BmsProcess -FilePath $env:ComSpec -Arguments '/d /c exit 7' -TimeoutSeconds 15 }
    catch { $failure = $_.Exception.Message }
    Assert-Check ($failure.Contains('exit code 7')) 'unexpected installer exit code fails'

    Initialize-BmsStep -Id 'detection' -Name 'Detection'
    $failure = ''
    try { Invoke-BmsCommand -Code 'exit 3010' -Phase 'Checking installation' -TimeoutSeconds 15 }
    catch { $failure = $_.Exception.Message }
    Assert-Check ($failure.Contains('exit code 3010')) 'command detection accepts only exit zero'

    $consoleProbe = @'
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class BmsConsoleProbe { [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window); }'
$visible = [BmsConsoleProbe]::IsWindowVisible([BmsConsoleProbe]::GetConsoleWindow())
[IO.File]::WriteAllText((Join-Path $env:BMS_ROOT_PATH 'console-visible.txt'), [string]$visible)
'@
    $consoleProbePath = Join-Path $testRoot 'console-probe.ps1'
    [IO.File]::WriteAllText($consoleProbePath, $consoleProbe, [Text.Encoding]::UTF8)
    Initialize-BmsStep -Id 'hidden-process' -Name 'Hidden process'
    Invoke-BmsProcess -FilePath 'powershell.exe' -Arguments ('-NoProfile -ExecutionPolicy Bypass -File "' + $consoleProbePath + '"') -TimeoutSeconds 30
    Assert-Check ([IO.File]::ReadAllText((Join-Path $testRoot 'console-visible.txt')) -eq 'False') 'installer worker starts its child without a visible console'
    Remove-Item -LiteralPath (Join-Path $testRoot 'console-visible.txt')
    Initialize-BmsStep -Id 'hidden-command' -Name 'Hidden command'
    Invoke-BmsCommand -Code $consoleProbe -Phase 'Checking installation' -TimeoutSeconds 30
    Assert-Check ([IO.File]::ReadAllText((Join-Path $testRoot 'console-visible.txt')) -eq 'False') 'provisioning commands run without a visible PowerShell console'

    Invoke-BmsStep -Id 'child-failure' -Name 'Child failure' -Action {
        Write-BmsState -Status 'FAILED' -Message 'Download stalled: fixture detail.' -Force
        throw 'Installing failed with exit code 1.'
    }
    $reported = Read-BmsJsonFile -Path (Join-Path $testRoot 'State\child-failure.json')
    Assert-Check ($reported.Message -eq 'Download stalled: fixture detail.') 'specific child error survives an outer worker failure'

    $completion = Join-Path $testRoot 'child-complete.txt'
    $child = Join-Path $testRoot 'child.ps1'
    $launcher = Join-Path $testRoot 'launcher.ps1'
    [IO.File]::WriteAllText($child, "Start-Sleep -Seconds 2; [IO.File]::WriteAllText('$completion', 'done')", [Text.Encoding]::UTF8)
    $launcherCode = 'Start-Process -FilePath powershell.exe -ArgumentList ''-NoProfile -ExecutionPolicy Bypass -File "' + $child + '"'' | Out-Null; exit 0'
    [IO.File]::WriteAllText($launcher, $launcherCode, [Text.Encoding]::UTF8)
    Initialize-BmsStep -Id 'tree' -Name 'Process tree'
    Invoke-BmsProcess -FilePath 'powershell.exe' -Arguments ('-NoProfile -ExecutionPolicy Bypass -File "' + $launcher + '"') -TimeoutSeconds 20
    Assert-Check (Test-Path -LiteralPath $completion) 'bootstrapper launcher exit does not end monitoring before its child'

    Initialize-BmsStep -Id 'timeout' -Name 'Timeout'
    $failure = ''
    try { Invoke-BmsProcess -FilePath 'powershell.exe' -Arguments '-NoProfile -Command "Start-Sleep -Seconds 4"' -TimeoutSeconds 1 }
    catch { $failure = $_.Exception.Message }
    Assert-Check ($failure.Contains('was left running')) 'installer timeout does not kill the worker or its installer'
    $active = @(Get-BmsActiveOperations -Id 'timeout')
    Assert-Check ($active.Count -eq 1) 'timed-out worker retains its exact process identity'
    $script:attempts = 0
    Invoke-BmsStep -Id 'timeout' -Name 'Timeout' -Action { $script:attempts++ }
    Assert-Check ($script:attempts -eq 0) 'retry cannot overlap a timed-out running installer'
    foreach ($operation in $active) {
        $worker = Get-Process -Id $operation.ProcessId
        $testWorkers += $worker
        Assert-Check ($worker.WaitForExit(15000)) 'timed-out worker eventually finishes naturally'
    }
    Assert-Check (@(Get-BmsActiveOperations -Id 'timeout').Count -eq 0) 'completed worker markers are cleaned up'
    Invoke-BmsStep -Id 'timeout' -Name 'Timeout' -Action { $script:attempts++ }
    Assert-Check ($script:attempts -eq 1) 'retry is available after the previous process tree exits'

    $lockPath = Join-Path $testRoot 'Locks\locked.lock'
    $lock = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    $script:attempts = 0
    try { Invoke-BmsStep -Id 'locked' -Name 'Locked' -Action { $script:attempts++ } }
    finally { $lock.Dispose() }
    Assert-Check ($script:attempts -eq 0) 'two provisioning attempts cannot acquire the same app lock'
    Write-Host "Validated $passed provisioning runtime assertions using mocked DNS, loopback fixtures and controlled child processes."
} finally {
    foreach ($job in $serverJobs) {
        Stop-Job -Job $job -ErrorAction SilentlyContinue
        Remove-Job -Job $job -Force -ErrorAction SilentlyContinue
    }
    foreach ($worker in $testWorkers) { $worker.Dispose() }
    Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
