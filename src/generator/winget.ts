// Microsoft's stable Windows Sandbox bootstrap. Embedded only when selected.
export const wingetBootstrap = String.raw`$ProgressPreference = 'SilentlyContinue'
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
}`;
