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
  if ([string]$Value -match '^\d+\.\d+\.\d+\.\d+$' -and [version]::TryParse([string]$Value, [ref]$version) -and $version -gt [version]'0.0.0.0') { return $version.ToString() }
}

function Get-BmsWebView2Roots {
  @([Environment]::GetEnvironmentVariable('ProgramFiles(x86)'), $env:ProgramFiles, $env:LOCALAPPDATA) | Where-Object { $_ } | Select-Object -Unique | ForEach-Object {
    Join-Path $_ 'Microsoft\EdgeWebView\Application'
  }
}

function Get-BmsWebView2Runtime {
  param([ValidateSet('x64', 'x86', 'arm64')][string]$ClientArchitecture = 'x64')
  $best = $null
  $client = 'EBWebView\' + $ClientArchitecture.ToLowerInvariant() + '\EmbeddedBrowserWebView.dll'
  foreach ($root in @(Get-BmsWebView2Roots)) {
    foreach ($directory in @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) {
      $version = ConvertTo-BmsWebView2Version -Value $directory.Name
      if (-not $version) { continue }
      $complete = $true
      foreach ($file in @('msedgewebview2.exe', 'msedge.dll', $client)) {
        if (-not (Test-Path -LiteralPath (Join-Path $directory.FullName $file) -PathType Leaf -ErrorAction SilentlyContinue)) { $complete = $false; break }
      }
      if ($complete -and (-not $best -or [version]$version -gt [version]$best.Version)) {
        $best = [pscustomobject]@{ Path = $directory.FullName; Version = $version }
      }
    }
  }
  return $best
}

function Start-BmsWebView2App {
  param([Parameter(Mandatory=$true)][string]$FilePath, [string]$Arguments = '', [ValidateSet('x64', 'x86', 'arm64')][string]$ClientArchitecture = 'x64')
  $runtime = Get-BmsWebView2Runtime -ClientArchitecture $ClientArchitecture
  if (-not $runtime) { throw "WebView2 Runtime files for $ClientArchitecture were not found. Retry Microsoft Edge WebView2 Runtime in the Toolbox." }
  Write-BmsLog "Launching $FilePath with WebView2 $($runtime.Version) at $($runtime.Path)."
  $start = New-Object System.Diagnostics.ProcessStartInfo
  $start.FileName = $FilePath
  $start.WorkingDirectory = Split-Path -Parent $FilePath
  $start.Arguments = $Arguments
  $start.UseShellExecute = $false
  $start.EnvironmentVariables['WEBVIEW2_BROWSER_EXECUTABLE_FOLDER'] = $runtime.Path
  return [Diagnostics.Process]::Start($start)
}

function Invoke-BmsWebView2Install {
  Write-BmsState -Status 'INSTALLING' -Phase 'Checking runtime' -Force
  $runtime = Get-BmsWebView2Runtime
  if ($runtime) { Write-BmsLog "WebView2 Runtime $($runtime.Version) found at $($runtime.Path)."; return }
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
  $runtime = Get-BmsWebView2Runtime
  if (-not $runtime) { throw 'WebView2 Runtime files for x64 applications were not found after installing the standalone package.' }
  Write-BmsLog "WebView2 Runtime $($runtime.Version) found at $($runtime.Path)."
}
`;
