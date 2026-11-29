param(
    [string]$Helpers = (Join-Path $PSScriptRoot '..\validation-output\powershell\02-toolbox\helpers.ps1')
)
$ErrorActionPreference = 'Stop'
$passed = 0
$script:BmsRoot = Join-Path ([IO.Path]::GetTempPath()) ('bms-webview2-' + [Guid]::NewGuid().ToString('N'))

function Assert-Check {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw "FAILED: $Message" }
    $script:passed++
    Write-Host "PASS: $Message"
}

# Load only the two functions under test. The real registry, download and
# process functions are never loaded or called by these controlled cases.
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Helpers, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw ('WebView2 fixture parse failed: ' + ($parseErrors.Message -join '; ')) }
$definitions = @{}
foreach ($node in $ast.FindAll({
    param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
        $node.Name -in @('ConvertTo-BmsWebView2Version', 'Invoke-BmsWebView2Install')
}, $true)) {
    $definitions[$node.Name] = [scriptblock]::Create($node.Extent.Text)
}
if ($definitions.Count -ne 2) { throw 'The generated helpers must contain both WebView2 test functions.' }
. ($definitions['ConvertTo-BmsWebView2Version'])

foreach ($invalid in @($null, '', '0.0.0.0', 'not-a-version')) {
    Assert-Check ($null -eq (ConvertTo-BmsWebView2Version -Value $invalid)) "invalid or missing WebView2 version '$invalid' is not detected as installed"
}
Assert-Check ((ConvertTo-BmsWebView2Version -Value '158.0.4370.45') -eq '158.0.4370.45') 'a valid positive WebView2 version is retained'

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
        SuccessCodes = @()
        Failure = ''
    }
    . ($definitions['Invoke-BmsWebView2Install'])
    function Get-BmsNativeArchitecture { return $case.Architecture }
    function Get-BmsWebView2Version {
        $case.DetectionCount++
        $case.Events.Add('detect')
        if ($case.DetectionCount -eq 1) { return $case.BeforeVersion }
        return $case.AfterVersion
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
        $case.SuccessCodes = $SuccessCodes
        if ($case.InstallerError) { throw $case.InstallerError }
    }
    function Write-BmsState { param([string]$Status, [string]$Phase, [string]$Message, [switch]$Force) }
    function Write-BmsLog { param([string]$Message) }
    try { Invoke-BmsWebView2Install | Out-Null }
    catch { $case.Failure = $_.Exception.Message }
    return $case
}

$installed = Invoke-WebView2Scenario -Architecture 'ARM64' -BeforeVersion '158.0.4370.45'
Assert-Check (-not $installed.Failure -and ($installed.Events -join ',') -eq 'detect') 'an existing runtime skips downloads and installers'

foreach ($target in @(
    @{ Architecture = 'ARM64'; Link = 'https://go.microsoft.com/fwlink/p/?LinkId=2099616'; FileName = 'MicrosoftEdgeWebView2RuntimeInstallerARM64.exe' },
    @{ Architecture = 'X64'; Link = 'https://go.microsoft.com/fwlink/p/?LinkId=2124701'; FileName = 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe' }
)) {
    $result = Invoke-WebView2Scenario -Architecture $target.Architecture
    Assert-Check (-not $result.Failure -and $result.Url -eq $target.Link) "$($target.Architecture) selects its official native standalone installer"
    Assert-Check ($result.Installer -eq $result.Output -and [IO.Path]::GetFileName($result.Installer) -eq $target.FileName -and $result.Arguments -eq '/silent /install') "$($target.Architecture) installs the downloaded native package silently"
    Assert-Check (($result.Events -join ',') -eq 'detect,download,install,detect' -and ($result.SuccessCodes -join ',') -eq '0,3010') "$($target.Architecture) requires detection after an accepted installer result"
}

$unsupported = Invoke-WebView2Scenario -Architecture 'X86'
Assert-Check ($unsupported.Failure -match 'architect' -and ($unsupported.Events -join ',') -eq 'detect') 'unsupported architecture fails before any download or installation'

$failed = Invoke-WebView2Scenario -Architecture 'ARM64' -InstallerError 'Installing failed: -2147219198 (0x80040902).'
Assert-Check ($failed.Failure -like '*0x80040902*' -and ($failed.Events -join ',') -eq 'detect,download,install') 'an installer failure remains a failure even if a later runtime check could succeed'

$missing = Invoke-WebView2Scenario -Architecture 'ARM64' -AfterVersion ''
Assert-Check ($missing.Failure -and ($missing.Events -join ',') -eq 'detect,download,install,detect') 'a successful installer without a detected runtime still fails'

Write-Host "Validated $passed WebView2 runtime assertions using mocked detection, downloads and installers."
