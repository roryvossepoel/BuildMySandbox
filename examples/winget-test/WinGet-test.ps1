# Standalone Build My Sandbox WinGet trial; not the full Toolbox.
$ErrorActionPreference = 'Stop'
$root = 'C:\SandboxToolbox\Logs'
New-Item -Path $root -ItemType Directory -Force | Out-Null
$log = Join-Path $root 'WinGet-test.log'
function Write-BmsLog {
  param([string]$Message)
  $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $Message
  Add-Content -LiteralPath $log -Value $line -Encoding UTF8
  Write-Host $line
}
function Write-BmsState {
  param([string]$Status, [string]$Phase, [string]$Message, [switch]$Force)
  Write-BmsLog ("$Status $Phase $Message".Trim())
}
$Host.UI.RawUI.WindowTitle = 'Build My Sandbox - WinGet test'
Write-BmsLog 'Starting WinGet provisioning in Windows Sandbox.'
try {
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Test-WinGetCli {
  try {
    $exe = Get-Command winget.exe -CommandType Application -ErrorAction Stop
    $version = & $exe.Source --version
    if ($LASTEXITCODE -eq 0 -and $version -match '^v?\d+\.\d+') {
      Write-BmsLog ("WinGet CLI: " + $version)
      return $true
    }
  } catch {}
  return $false
}
if (-not (Test-WinGetCli)) {
  Write-BmsState -Status 'INSTALLING' -Phase 'Installing WinGet module' -Force
  try {
    Install-PackageProvider -Name NuGet -Force -ErrorAction Stop | Out-Null
    Install-Module -Name Microsoft.WinGet.Client -Repository PSGallery -Scope AllUsers -Force -ErrorAction Stop
    Import-Module Microsoft.WinGet.Client -ErrorAction Stop
    Write-BmsState -Status 'INSTALLING' -Phase 'Installing App Installer' -Force
    Repair-WinGetPackageManager -AllUsers -ErrorAction Stop
    if (-not (Test-WinGetCli)) {
      Write-BmsState -Status 'INSTALLING' -Phase 'Registering App Installer' -Force
      Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop
      $deadline = [DateTime]::UtcNow.AddSeconds(30)
      do {
        if (Test-WinGetCli) { break }
        Start-Sleep -Seconds 2
      } while ([DateTime]::UtcNow -lt $deadline)
    }
    if (-not (Test-WinGetCli)) { throw 'WinGet CLI is not available in the Sandbox user session.' }
  } catch {
    Write-BmsState -Status 'FAILED' -Message $_.Exception.Message -Force
    throw
  }
}
  Write-BmsLog 'READY - WinGet is available. You can now run winget --info or winget search.'
} catch {
  Write-BmsLog ('FAILED - ' + $_.Exception.Message)
  Write-Host 'See C:\SandboxToolbox\Logs\WinGet-test.log for details.' -ForegroundColor Yellow
}
