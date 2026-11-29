// Included only when the selected tools need WebView2. Initial provisioning and
// Retry call this same helper, including both presence checks.
export const webview2Helpers = String.raw`
function Get-BmsNativeArchitecture {
  try { $architecture = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() }
  catch {
    $architecture = $env:PROCESSOR_ARCHITEW6432
    if (-not $architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
  }
  return ([string]$architecture).ToUpperInvariant()
}

function ConvertTo-BmsWebView2Version {
  param([object]$Value)
  [version]$version = $null
  if ([version]::TryParse([string]$Value, [ref]$version) -and $version -gt [version]'0.0.0.0') { return $version.ToString() }
}

function Get-BmsWebView2Version {
  $path = 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
  foreach ($hive in @('LocalMachine', 'CurrentUser')) {
    foreach ($view in @('Registry64', 'Registry32')) {
      $base = $null; $key = $null
      try {
        $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]$hive, [Microsoft.Win32.RegistryView]$view)
        $key = $base.OpenSubKey($path)
        if ($key) {
          $version = ConvertTo-BmsWebView2Version -Value $key.GetValue('pv')
          if ($version) { return $version }
        }
      } catch {} finally {
        if ($key) { $key.Dispose() }
        if ($base) { $base.Dispose() }
      }
    }
  }
}

function Invoke-BmsWebView2Install {
  Write-BmsState -Status 'INSTALLING' -Phase 'Checking runtime' -Force
  $version = Get-BmsWebView2Version
  if ($version) { Write-BmsLog "WebView2 Runtime $version is already installed."; return }
  $architecture = Get-BmsNativeArchitecture
  switch ($architecture) {
    'ARM64' { $url = 'https://go.microsoft.com/fwlink/p/?LinkId=2099616'; $suffix = 'ARM64' }
    'X64' { $url = 'https://go.microsoft.com/fwlink/p/?LinkId=2124701'; $suffix = 'X64' }
    'AMD64' { $url = 'https://go.microsoft.com/fwlink/p/?LinkId=2124701'; $suffix = 'X64' }
    default { throw "WebView2 Runtime is not configured for Windows architecture '$architecture'." }
  }
  $installer = Join-Path $script:BmsRoot ('Downloads\MicrosoftEdgeWebView2RuntimeInstaller' + $suffix + '.exe')
  Download-File -Url $url -Output $installer -Description "WebView2 Runtime ($suffix)"
  Invoke-BmsProcess -FilePath $installer -Arguments '/silent /install' -Phase 'Installing' -TimeoutSeconds 900
  Write-BmsState -Status 'INSTALLING' -Phase 'Checking runtime' -Force
  $version = Get-BmsWebView2Version
  if (-not $version) { throw 'WebView2 Runtime was not detected after installing the standalone package.' }
  Write-BmsLog "WebView2 Runtime $version detected after installation."
}
`;
