param(
    [string]$Helpers = (Join-Path $PSScriptRoot '..\validation-output\powershell\02-toolbox\helpers.ps1')
)
$ErrorActionPreference = 'Stop'
$passed = 0
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('bms-webview2-' + [Guid]::NewGuid().ToString('N'))
$script:BmsRoot = $testRoot
$testProcesses = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()

function Assert-Check {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw "FAILED: $Message" }
    $script:passed++
    Write-Host "PASS: $Message"
}

# Load only the functions under test, never the full provisioning script. The
# discovery roots are temporary fixtures; downloads and installs stay mocked.
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Helpers, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw ('WebView2 fixture parse failed: ' + ($parseErrors.Message -join '; ')) }
$functionNames = @('ConvertTo-BmsWebView2Version', 'Get-BmsWebView2Runtime', 'Invoke-BmsWebView2Install', 'Start-BmsWebView2App')
$definitions = @{}
foreach ($node in $ast.FindAll({
    param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -in $functionNames
}, $true)) {
    $definitions[$node.Name] = [scriptblock]::Create($node.Extent.Text)
}
foreach ($name in $functionNames) {
    if (-not $definitions.ContainsKey($name)) { throw "The generated helpers must contain $name." }
}
. ($definitions['ConvertTo-BmsWebView2Version'])

function New-RuntimeFixture {
    param(
        [string]$ApplicationRoot,
        [string]$Version,
        [string[]]$ClientArchitectures = @('x64'),
        [string[]]$Omit = @()
    )
    $folder = Join-Path $ApplicationRoot $Version
    $files = @('msedgewebview2.exe', 'msedge.dll')
    foreach ($architecture in $ClientArchitectures) {
        $files += ('EBWebView\' + $architecture + '\EmbeddedBrowserWebView.dll')
    }
    foreach ($relativePath in $files) {
        if ($relativePath -in $Omit) { continue }
        $path = Join-Path $folder $relativePath
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
        # Presence fixtures only: these files are deliberately never executed.
        [IO.File]::WriteAllText($path, 'BMS file-presence fixture')
    }
    return $folder
}

function Invoke-WebView2Scenario {
    param(
        [string]$Architecture,
        [string]$BeforeVersion = '',
        [string]$AfterVersion = '158.0.4370.45',
        [string]$InstallerError = ''
    )
    $case = @{
        Architecture = $Architecture
        BeforeVersion = $BeforeVersion
        AfterVersion = $AfterVersion
        InstallerError = $InstallerError
        DetectionCount = 0
        Events = [System.Collections.Generic.List[string]]::new()
        Url = ''
        Output = ''
        Installer = ''
        Arguments = ''
        TimeoutSeconds = 0
        SuccessCodes = @()
        Failure = ''
    }
    . ($definitions['Invoke-BmsWebView2Install'])
    function Get-BmsNativeArchitecture { return $case.Architecture }
    function Get-BmsWebView2Runtime {
        param([string]$ClientArchitecture = 'x64')
        $case.DetectionCount++
        $case.Events.Add('detect')
        $version = if ($case.DetectionCount -eq 1) { $case.BeforeVersion } else { $case.AfterVersion }
        if ($version) {
            return [pscustomobject]@{ Path = (Join-Path $testRoot ('installed\' + $version)); Version = $version }
        }
    }
    function Download-File {
        param([string]$Url, [string]$Output, [string]$Description)
        $case.Events.Add('download')
        $case.Url = $Url
        $case.Output = $Output
    }
    function Invoke-BmsProcess {
        param([string]$FilePath, [string]$Arguments, [string]$Phase, [int]$TimeoutSeconds, [int[]]$SuccessCodes = @(0, 3010))
        $case.Events.Add('install')
        $case.Installer = $FilePath
        $case.Arguments = $Arguments
        $case.TimeoutSeconds = $TimeoutSeconds
        $case.SuccessCodes = $SuccessCodes
        if ($case.InstallerError) { throw $case.InstallerError }
    }
    function Write-BmsState { param([string]$Status, [string]$Phase, [string]$Message, [switch]$Force) }
    function Write-BmsLog { param([string]$Message) }
    try { Invoke-BmsWebView2Install | Out-Null }
    catch { $case.Failure = $_.Exception.Message }
    return $case
}

function Get-EnvironmentSnapshot {
    $snapshot = @{}
    foreach ($target in @('Process', 'User', 'Machine')) {
        $snapshot[$target] = [Environment]::GetEnvironmentVariable('WEBVIEW2_BROWSER_EXECUTABLE_FOLDER', [EnvironmentVariableTarget]$target)
    }
    return $snapshot
}

try {
    [IO.Directory]::CreateDirectory($testRoot) | Out-Null
    foreach ($invalid in @($null, '', '0.0.0.0', 'not-a-version', '158.0', '158.0.4370')) {
        Assert-Check ($null -eq (ConvertTo-BmsWebView2Version -Value $invalid)) "invalid or incomplete WebView2 version '$invalid' is rejected"
    }
    Assert-Check ((ConvertTo-BmsWebView2Version -Value '158.0.4370.45') -eq '158.0.4370.45') 'a valid positive four-part WebView2 version is retained'

    & {
        . ($definitions['Get-BmsWebView2Runtime'])
        $applicationRoot = Join-Path $testRoot 'File fixtures\Application'
        [IO.Directory]::CreateDirectory($applicationRoot) | Out-Null
        function Get-BmsWebView2Roots { return $applicationRoot }
        # Simulate the obsolete pv-only discovery result without reading or
        # writing registry keys. It must not make the new detector succeed.
        function Get-BmsWebView2Version { return '999.0.0.1' }
        Assert-Check ($null -eq (Get-BmsWebView2Runtime)) 'a legacy registry-only version without runtime files is not accepted'

        New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '999.0.0.1' -Omit @('msedgewebview2.exe') | Out-Null
        Assert-Check ($null -eq (Get-BmsWebView2Runtime)) 'a runtime folder without its browser executable is not accepted'

        New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '99.0.0.1' | Out-Null
        $newestX64 = New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '100.0.0.1'
        New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '101.0.0.1' -Omit @('msedge.dll') | Out-Null
        $newestArm64 = New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '102.0.0.1' -ClientArchitectures @('arm64')
        New-RuntimeFixture -ApplicationRoot $applicationRoot -Version '0.0.0.0' | Out-Null
        New-RuntimeFixture -ApplicationRoot $applicationRoot -Version 'not-a-version' | Out-Null
        $x64Runtime = Get-BmsWebView2Runtime -ClientArchitecture 'x64'
        Assert-Check ($x64Runtime.Path -eq $newestX64 -and $x64Runtime.Version -eq '100.0.0.1') 'discovery uses numeric versions and selects the newest complete x64 runtime'
        $arm64Runtime = Get-BmsWebView2Runtime -ClientArchitecture 'arm64'
        Assert-Check ($arm64Runtime.Path -eq $newestArm64 -and $arm64Runtime.Version -eq '102.0.0.1') 'runtime selection checks the requested client architecture independently of the host'
        Assert-Check ($null -eq (Get-BmsWebView2Runtime -ClientArchitecture 'x86')) 'runtime files without the requested client DLL are not accepted'
    }

    $installed = Invoke-WebView2Scenario -Architecture 'ARM64' -BeforeVersion '158.0.4370.45'
    Assert-Check (-not $installed.Failure -and ($installed.Events -join ',') -eq 'detect') 'an existing complete runtime skips downloads and installers'

    foreach ($target in @(
        @{ Architecture = 'ARM64'; Link = 'https://go.microsoft.com/fwlink/p/?LinkId=2099616'; FileName = 'MicrosoftEdgeWebView2RuntimeInstallerARM64.exe' },
        @{ Architecture = 'X64'; Link = 'https://go.microsoft.com/fwlink/p/?LinkId=2124701'; FileName = 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe' }
    )) {
        $result = Invoke-WebView2Scenario -Architecture $target.Architecture
        Assert-Check (-not $result.Failure -and $result.Url -eq $target.Link) "$($target.Architecture) selects its official native standalone installer"
        Assert-Check ($result.Installer -eq $result.Output -and [IO.Path]::GetFileName($result.Installer) -eq $target.FileName -and $result.Arguments -eq '/silent /install' -and $result.TimeoutSeconds -eq 900) "$($target.Architecture) installs the downloaded native package silently with a deadline"
        Assert-Check (($result.Events -join ',') -eq 'detect,download,install,detect' -and ($result.SuccessCodes -join ',') -eq '0,3010') "$($target.Architecture) requires complete-runtime detection after an accepted installer result"
    }

    $unsupported = Invoke-WebView2Scenario -Architecture 'X86'
    Assert-Check ($unsupported.Failure -match 'architect' -and ($unsupported.Events -join ',') -eq 'detect') 'unsupported architecture fails before any download or installation'
    $failed = Invoke-WebView2Scenario -Architecture 'ARM64' -InstallerError 'Installing failed: -2147219198 (0x80040902).'
    Assert-Check ($failed.Failure -like '*0x80040902*' -and ($failed.Events -join ',') -eq 'detect,download,install') 'an installer failure remains a failure even if a later runtime check could succeed'
    $missing = Invoke-WebView2Scenario -Architecture 'ARM64' -AfterVersion ''
    Assert-Check ($missing.Failure -and ($missing.Events -join ',') -eq 'detect,download,install,detect') 'a successful installer without complete runtime files still fails'

    & {
        . ($definitions['Get-BmsWebView2Runtime'])
        . ($definitions['Start-BmsWebView2App'])
        $launch = @{ Root = (Join-Path $testRoot 'Launch fixtures\Application') }
        function Get-BmsWebView2Roots { return $launch.Root }
        function Write-BmsLog { param([string]$Message) }
        $environmentBefore = Get-EnvironmentSnapshot
        $powershellPath = Join-Path $PSHOME 'powershell.exe'
        if (-not (Test-Path -LiteralPath $powershellPath -PathType Leaf)) { throw 'The controlled launch test requires Windows PowerShell.' }

        foreach ($version in @('201.0.0.1', '202.0.0.1')) {
            $runtimePath = New-RuntimeFixture -ApplicationRoot $launch.Root -Version $version
            $reportPath = Join-Path $testRoot ('child-' + $version + '.json')
            $probe = @'
$ErrorActionPreference = 'Stop'
$report = [pscustomobject]@{
    BrowserFolder = [Environment]::GetEnvironmentVariable('WEBVIEW2_BROWSER_EXECUTABLE_FOLDER', 'Process')
    ProcessId = $PID
}
[IO.File]::WriteAllText('__BMS_REPORT__', ($report | ConvertTo-Json -Compress), [Text.Encoding]::UTF8)
'@
            $probe = $probe.Replace('__BMS_REPORT__', $reportPath.Replace("'", "''"))
            $probeArguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($probe))
            $process = Start-BmsWebView2App -FilePath $powershellPath -Arguments $probeArguments -ClientArchitecture 'x64'
            Assert-Check ($process -is [System.Diagnostics.Process]) "launch $version returns the controlled child process"
            $testProcesses.Add($process)
            Assert-Check ($process.WaitForExit(15000)) "controlled child $version exits within its test deadline"
            Assert-Check ($process.ExitCode -eq 0 -and (Test-Path -LiteralPath $reportPath -PathType Leaf)) "controlled child $version writes its environment report"
            $report = [IO.File]::ReadAllText($reportPath) | ConvertFrom-Json
            Assert-Check ($report.BrowserFolder -eq $runtimePath -and $report.ProcessId -eq $process.Id) "launch $version resolves the current runtime and passes its folder only to the child"
        }

        $environmentAfter = Get-EnvironmentSnapshot
        foreach ($target in @('Process', 'User', 'Machine')) {
            Assert-Check ($environmentAfter[$target] -ceq $environmentBefore[$target]) "$target environment is unchanged by WebView2 app launches"
        }

        $launch.Root = Join-Path $testRoot 'Missing launch runtime'
        $failure = ''
        $unexpectedProcess = $null
        try {
            $unexpectedProcess = Start-BmsWebView2App -FilePath $powershellPath -Arguments $probeArguments -ClientArchitecture 'x64'
            if ($unexpectedProcess -is [System.Diagnostics.Process]) { $testProcesses.Add($unexpectedProcess) }
        } catch { $failure = $_.Exception.Message }
        Assert-Check ($failure -and $null -eq $unexpectedProcess) 'a missing complete runtime fails before starting an app process'
    }

    Write-Host "Validated $passed WebView2 runtime assertions using temporary files, mocked installers and controlled child processes."
} finally {
    foreach ($process in $testProcesses) {
        try {
            if (-not $process.HasExited) {
                $process.Kill()
                $process.WaitForExit(5000) | Out-Null
            }
        } finally { $process.Dispose() }
    }
    if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
