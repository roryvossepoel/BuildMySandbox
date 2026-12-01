# Build My Sandbox - Google Chrome architecture-aware installer
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Generated Sandboxes supply the same bounded download/process helpers used by
# every other app and by Retry. Manual standalone use retains the curl fallback.
$sharedProvisioning = $env:BMS_PROVISIONING_HELPER -and (Test-Path -LiteralPath $env:BMS_PROVISIONING_HELPER)
if ($sharedProvisioning) {
    . $env:BMS_PROVISIONING_HELPER -BmsRootPath $env:BMS_ROOT_PATH
    Initialize-BmsStep -Id $env:BMS_STEP_ID -Name $env:BMS_STEP_NAME -StartedUtc $env:BMS_STEP_STARTED
}

try {
try {
    $osArchitecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
} catch {
    $osArchitecture = $env:PROCESSOR_ARCHITECTURE
}

switch ($osArchitecture.ToUpperInvariant()) {
    'ARM64' {
        $downloadUrl = 'https://dl.google.com/tag/s/dl/chrome/install/googlechromestandaloneenterprise_arm64.msi'
        $packageName = 'GoogleChromeStandaloneEnterpriseARM64.msi'
    }
    'X64' {
        $downloadUrl = 'https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi'
        $packageName = 'GoogleChromeStandaloneEnterprise64.msi'
    }
    'AMD64' {
        $downloadUrl = 'https://dl.google.com/dl/chrome/install/googlechromestandaloneenterprise64.msi'
        $packageName = 'GoogleChromeStandaloneEnterprise64.msi'
    }
    default {
        throw "Google Chrome is not configured for Windows architecture '$osArchitecture'."
    }
}

$packagePath = Join-Path $env:TEMP $packageName
Remove-Item -LiteralPath $packagePath -Force -ErrorAction SilentlyContinue

Write-Output "Downloading Google Chrome for $osArchitecture..."
if ($sharedProvisioning) {
    Download-File -Url $downloadUrl -Output $packagePath -Description "Google Chrome for $osArchitecture" -ConnectTimeoutSeconds 30 -StallTimeoutSeconds 60 -TotalTimeoutSeconds 300
} elseif (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    & curl.exe -L --fail --silent --show-error --connect-timeout 30 --speed-time 60 --speed-limit 1 --max-time 300 -o $packagePath $downloadUrl
    if ($LASTEXITCODE -ne 0) {
        throw "Google Chrome download failed with curl exit code $LASTEXITCODE."
    }
} else {
    Invoke-WebRequest -Uri $downloadUrl -OutFile $packagePath -UseBasicParsing -TimeoutSec 300 -ErrorAction Stop
}

if (-not (Test-Path -LiteralPath $packagePath) -or (Get-Item -LiteralPath $packagePath).Length -le 0) {
    throw 'Google Chrome download is missing or empty.'
}

Write-Output 'Installing Google Chrome...'
if ($sharedProvisioning) {
    Invoke-BmsProcess -FilePath 'msiexec.exe' -Arguments ('/i "' + $packagePath + '" /qn /norestart') -Phase 'Installing' -TimeoutSeconds 900
} else {
    $process = Start-Process -FilePath 'msiexec.exe' -ArgumentList ('/i "' + $packagePath + '" /qn /norestart') -PassThru
    if (-not $process.WaitForExit(900000)) {
        throw "Google Chrome installation exceeded 15 minutes. Process $($process.Id) was left running; wait for it to exit before trying again."
    }
    if ($process.ExitCode -notin @(0, 3010)) {
        throw "Google Chrome installer failed with exit code $($process.ExitCode)."
    }
}

Write-Output "Google Chrome installation completed for $osArchitecture."
} catch {
    $message = $_.Exception.Message
    if ($sharedProvisioning) {
        Write-BmsLog "Google Chrome provisioning failed: $message"
        Write-BmsState -Status 'FAILED' -Message $message -Force
    }
    throw
}
