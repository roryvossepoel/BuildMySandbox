import type { AppManifest } from '../types.js';
import { psQuote } from './powershell.js';

export interface ToolboxStep {
  id: string;
  name: string;
  retryPath?: string;
}

// Generate the tested Toolbox directly. No runtime string patching is needed.
export function generateToolboxUi(apps: AppManifest[], steps: ToolboxStep[]): string {
  const names = steps.map(step => psQuote(step.name)).join(', ');
  const stepEntries = steps.map(step => '  ' + psQuote(step.name) + ' = ' + psQuote(step.id)).join('\n');
  const retryEntries = steps.filter(step => step.retryPath).map(step => '  ' + psQuote(step.name) + ' = ' + psQuote(step.retryPath!)).join('\n');
  const webviewEntries = apps.filter(app => app.dependencies?.includes('webview2')).map(app => {
    const architecture = app.packageMetadata?.packageArchitecture;
    if (!architecture || !['x64', 'arm64', 'x86', 'auto'].includes(architecture)) {
      throw new Error(app.id + ': a WebView2 app requires an explicit package architecture.');
    }
    return '  ' + psQuote(app.name) + ' = ' + psQuote(architecture);
  }).join('\n');
  // Keep the JSON ASCII so PowerShell's smart-quote rules cannot alter it.
  // Literal JSON compresses repeated action paths much better than nested base64.
  const actionsJson = JSON.stringify(Object.fromEntries(apps.map(app => [app.name, app.actions ?? []])))
    .replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  // The Toolbox starts before provisioning. Newly installed package managers
  // update registry environment variables, not the existing Toolbox process.
  const refreshManagerEnvironment = apps.some(app => ['chocolatey', 'scoop', 'unigetui'].includes(app.id)) ? String.raw`
    foreach ($scope in @('Machine', 'User')) {
      $paths = [Environment]::GetEnvironmentVariable('Path', $scope) -split ';'
      foreach ($entry in $paths) {
        if ($entry -and $entry -notin ($env:Path -split ';')) { $env:Path += ';' + $entry }
      }
      foreach ($key in @('ChocolateyInstall', 'SCOOP', 'SCOOP_GLOBAL')) {
        $value = [Environment]::GetEnvironmentVariable($key, $scope)
        if ($value) { [Environment]::SetEnvironmentVariable($key, $value, 'Process') }
      }
    }
` : '';
  return String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

. 'C:\SandboxToolbox\ProvisioningHelpers.ps1'
$StateDirectory = 'C:\SandboxToolbox\State'
$script:Latest = @{}
$RetryProcesses = @{}
$LogFile = 'C:\SandboxToolbox\Logs\BuildMySandbox.log'
$Names = @(${names})
$StepMap = @{
${stepEntries}
}
$Rows = @{}
$RetryButtons = @{}
$RetryMap = @{
${retryEntries}
}
$ActionJson = ${psQuote(actionsJson)}
$ActionObject = ConvertFrom-Json $ActionJson
$ActionMap = @{}
foreach ($actionProperty in $ActionObject.PSObject.Properties) {
  $ActionMap[[string]$actionProperty.Name] = @($actionProperty.Value)
}
$WebView2Apps = @{
${webviewEntries}
}

function Invoke-ToolAction {
  param($Action, [string]$WebView2Architecture = '')
  try {
    ${refreshManagerEnvironment}
    if ($WebView2Architecture -eq 'auto') {
      $WebView2Architecture = (Get-BmsNativeArchitecture).ToLowerInvariant()
      if ($WebView2Architecture -eq 'amd64') { $WebView2Architecture = 'x64' }
    }
    if ($Action.type -eq 'folder') {
      Start-Process -FilePath 'explorer.exe' -ArgumentList ([string]$Action.path) | Out-Null
      return
    }

    $target = if ($Action.type -eq 'app') { [string]$Action.path } else { [string]$Action.command }
    $args = [string]$Action.arguments
    if ($Action.elevated -eq $true) {
      if ([string]::IsNullOrWhiteSpace($args)) {
        Start-Process -FilePath $target -Verb RunAs | Out-Null
      } else {
        Start-Process -FilePath $target -ArgumentList $args -Verb RunAs | Out-Null
      }
    } elseif ($WebView2Architecture -and $Action.type -eq 'app') {
      Start-BmsWebView2App -FilePath $target -Arguments $args -ClientArchitecture $WebView2Architecture | Out-Null
    } else {
      if ([string]::IsNullOrWhiteSpace($args)) {
        Start-Process -FilePath $target | Out-Null
      } else {
        Start-Process -FilePath $target -ArgumentList $args | Out-Null
      }
    }
  } catch {
    [System.Windows.MessageBox]::Show($_.Exception.Message, 'Build My Sandbox') | Out-Null
  }
}

try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class BmsTaskbarIdentity {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern int SetCurrentProcessExplicitAppUserModelID(string appID);
}
'@ -ErrorAction SilentlyContinue
  [BmsTaskbarIdentity]::SetCurrentProcessExplicitAppUserModelID('BuildMySandbox.Toolbox') | Out-Null
} catch {}

$IconPath = 'C:\SandboxToolbox\BuildMySandbox.ico'
$window = New-Object System.Windows.Window
if (Test-Path $IconPath) {
  try {
    $window.Icon = [System.Windows.Media.Imaging.BitmapFrame]::Create([System.Uri]::new($IconPath))
  } catch {}
}
$window.Title = 'Build My Sandbox'
$window.Width = 720
$window.Height = [Math]::Min(820, [Math]::Max(500, 330 + ($Names.Count * 82)))
$window.MinWidth = 600
$window.MinHeight = 460
$window.WindowStartupLocation = 'CenterScreen'
$window.Background = '#FFF9EF'
$window.Foreground = '#26344D'
$window.FontFamily = 'Segoe UI'

$root = New-Object System.Windows.Controls.Grid
$root.Margin = '24'
$window.Content = $root
$root.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
$root.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
$root.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = '*' }))
$root.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))

$header = New-Object System.Windows.Controls.Border
$header.CornerRadius = 24
$header.Padding = '22'
$header.Background = '#EEF3FF'
$header.BorderBrush = '#D9D9FF'
$header.BorderThickness = 1
[System.Windows.Controls.Grid]::SetRow($header, 0)
$root.Children.Add($header) | Out-Null

$headerGrid = New-Object System.Windows.Controls.Grid
$headerGrid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
$headerGrid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = '*' }))
$header.Child = $headerGrid

$mark = New-Object System.Windows.Controls.Border
$mark.Width = 56
$mark.Height = 56
$mark.CornerRadius = 18
$mark.Background = 'Transparent'
$mark.Margin = '0,0,16,0'
[System.Windows.Controls.Grid]::SetColumn($mark, 0)
$headerGrid.Children.Add($mark) | Out-Null
$markText = New-Object System.Windows.Controls.TextBlock
$markText.Text = 'BMS'
$markText.Foreground = '#5753C8'
$markText.FontSize = 15
$markText.FontWeight = 'Bold'
$markText.HorizontalAlignment = 'Center'
$markText.VerticalAlignment = 'Center'
if ($window.Icon) {
  $markImage = New-Object System.Windows.Controls.Image
  $markImage.Source = $window.Icon
  $markImage.Width = 56
  $markImage.Height = 56
  $markImage.Stretch = 'Uniform'
  $mark.Child = $markImage
} else {
  $mark.Child = $markText
}

$copy = New-Object System.Windows.Controls.StackPanel
$copy.VerticalAlignment = 'Center'
[System.Windows.Controls.Grid]::SetColumn($copy, 1)
$headerGrid.Children.Add($copy) | Out-Null
$title = New-Object System.Windows.Controls.TextBlock
$title.Text = 'Building your sandbox...'
$title.FontSize = 26
$title.FontWeight = 'SemiBold'
$title.Foreground = '#26344D'
$copy.Children.Add($title) | Out-Null
$subtitle = New-Object System.Windows.Controls.TextBlock
$subtitle.Text = 'A little sand, a few tools, almost ready.'
$subtitle.FontSize = 13
$subtitle.Foreground = '#758198'
$subtitle.Margin = '0,5,0,0'
$subtitle.TextWrapping = 'Wrap'
$copy.Children.Add($subtitle) | Out-Null

$progressGrid = New-Object System.Windows.Controls.Grid
$progressGrid.Margin = '0,18,0,14'
$progressGrid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = '*' }))
$progressGrid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
[System.Windows.Controls.Grid]::SetRow($progressGrid, 1)
$root.Children.Add($progressGrid) | Out-Null
$progress = New-Object System.Windows.Controls.ProgressBar
$progress.Height = 10
$progress.Minimum = 0
$progress.Maximum = [Math]::Max($Names.Count, 1)
$progress.Foreground = '#65D6B0'
$progress.Background = '#E9E6DF'
$progress.BorderThickness = 0
$progress.Margin = '0,0,14,0'
[System.Windows.Controls.Grid]::SetColumn($progress, 0)
$progressGrid.Children.Add($progress) | Out-Null
$counter = New-Object System.Windows.Controls.TextBlock
$counter.Text = "0 / $($Names.Count) ready"
$counter.Foreground = '#657086'
$counter.FontWeight = 'SemiBold'
$counter.VerticalAlignment = 'Center'
[System.Windows.Controls.Grid]::SetColumn($counter, 1)
$progressGrid.Children.Add($counter) | Out-Null

$scroll = New-Object System.Windows.Controls.ScrollViewer
$scroll.VerticalScrollBarVisibility = 'Auto'
$scroll.HorizontalScrollBarVisibility = 'Disabled'
[System.Windows.Controls.Grid]::SetRow($scroll, 2)
$root.Children.Add($scroll) | Out-Null
$stack = New-Object System.Windows.Controls.StackPanel
$stackStyle = [System.Windows.Style]::new([System.Windows.Controls.StackPanel])
$gutter = New-Object System.Windows.DataTrigger
$gutter.Binding = [System.Windows.Data.Binding]::new('ComputedVerticalScrollBarVisibility')
$gutter.Binding.Source = $scroll
$gutter.Value = [System.Windows.Visibility]::Visible
$gutter.Setters.Add([System.Windows.Setter]::new([System.Windows.FrameworkElement]::MarginProperty, [System.Windows.Thickness]::new(0,0,12,0)))
$stackStyle.Triggers.Add($gutter)
$stack.Style = $stackStyle
$scroll.Content = $stack

foreach ($name in $Names) {
  $card = New-Object System.Windows.Controls.Border
  $card.CornerRadius = 17
  $card.Padding = '15,13'
  $card.Margin = '0,0,0,10'
  $card.Background = '#FFFFFF'
  $card.BorderBrush = '#E7DFD2'
  $card.BorderThickness = 1

  $grid = New-Object System.Windows.Controls.Grid
  $grid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
  $grid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = '*' }))
  $grid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
  $grid.ColumnDefinitions.Add((New-Object System.Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
  $grid.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
  $grid.RowDefinitions.Add((New-Object System.Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
  $card.Child = $grid

  $dot = New-Object System.Windows.Shapes.Ellipse
  $dot.Width = 11
  $dot.Height = 11
  $dot.Fill = '#C9C5BD'
  $dot.Margin = '0,0,12,0'
  $dot.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($dot, 0)
  $grid.Children.Add($dot) | Out-Null

  $label = New-Object System.Windows.Controls.TextBlock
  $label.Text = $name
  $label.FontSize = 14
  $label.FontWeight = 'SemiBold'
  $label.Foreground = '#40506A'
  $label.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($label, 1)
  $grid.Children.Add($label) | Out-Null

  $actionPanel = New-Object System.Windows.Controls.StackPanel
  $actionPanel.Orientation = 'Horizontal'
  $actionPanel.Visibility = 'Collapsed'
  $actionPanel.Margin = '10,0,8,0'
  $actionPanel.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($actionPanel, 2)
  $grid.Children.Add($actionPanel) | Out-Null

  $retryButton = New-Object System.Windows.Controls.Button
  $retryButton.Content = 'Retry'
  $retryButton.Visibility = 'Collapsed'
  $retryButton.Margin = '10,0,14,0'
  $retryButton.Padding = '12,6'
  $retryButton.MinHeight = 30
  $retryButton.Background = '#FFF6F2'
  $retryButton.Foreground = '#B55F4F'
  $retryButton.BorderBrush = '#F0CDC4'
  $retryButton.BorderThickness = 1
  $retryButton.FontSize = 12
  $retryButton.FontWeight = 'SemiBold'
  $retryButton.Cursor = 'Hand'
  $retryButton.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($retryButton, 2)
  $grid.Children.Add($retryButton) | Out-Null
  $RetryButtons[[string]$name] = $retryButton

  if ($RetryMap.ContainsKey([string]$name)) {
    $capturedRetryPath = [string]$RetryMap[[string]$name]
    $capturedRetryName = [string]$name
    $capturedRetryButton = $retryButton
    $retryButton.Add_Click(({
      try {
        if (-not (Test-Path -LiteralPath $capturedRetryPath)) { throw "Retry script for $capturedRetryName was not found." }
        if (Test-BmsStepLocked -Id $StepMap[$capturedRetryName]) { return }
        if (@(Get-BmsActiveOperations -Id $StepMap[$capturedRetryName]).Count -gt 0) { return }
        $capturedRetryButton.IsEnabled = $false
        $RetryProcesses[$capturedRetryName] = Start-Process -FilePath 'powershell.exe' -ArgumentList ('-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $capturedRetryPath + '"') -WindowStyle Hidden -PassThru
      } catch {
        $capturedRetryButton.IsEnabled = $true
        [System.Windows.MessageBox]::Show($_.Exception.Message, 'Build My Sandbox') | Out-Null
      }
    }).GetNewClosure())
  }

  $actions = @()
  if ($ActionMap.ContainsKey([string]$name)) {
    $actions = @($ActionMap[[string]$name] | Where-Object { $_.ui -ne $false })
  }
  foreach ($action in $actions) {
    $actionButton = New-Object System.Windows.Controls.Button
    if (-not [string]::IsNullOrWhiteSpace([string]$action.uiLabel)) {
      $actionButton.Content = [string]$action.uiLabel
    } elseif ($actions.Count -eq 1) {
      $actionButton.Content = if ($action.type -eq 'folder') { 'Open folder' } else { 'Start' }
    } else {
      $actionButton.Content = [string]$action.name
    }
    $actionButton.Margin = '0,0,7,0'
    $actionButton.Padding = '12,6'
    $actionButton.MinHeight = 30
    $actionButton.Background = '#F5F3FF'
    $actionButton.Foreground = '#5753C8'
    $actionButton.BorderBrush = '#D6D0FF'
    $actionButton.BorderThickness = 1
    $actionButton.FontSize = 12
    $actionButton.FontWeight = 'SemiBold'
    $actionButton.Cursor = 'Hand'
    $selectedAction = $action
    $clientArchitecture = [string]$WebView2Apps[[string]$name]
    $actionButton.Add_Click(({ Invoke-ToolAction $selectedAction $clientArchitecture }).GetNewClosure())
    $actionPanel.Children.Add($actionButton) | Out-Null
  }

  $badge = New-Object System.Windows.Controls.Border
  $badge.CornerRadius = 10
  $badge.Padding = '9,4'
  $badge.Background = '#F3F0EA'
  $badge.VerticalAlignment = 'Center'
  [System.Windows.Controls.Grid]::SetColumn($badge, 3)
  $grid.Children.Add($badge) | Out-Null
  $badgeText = New-Object System.Windows.Controls.TextBlock
  $badgeText.Text = 'PENDING'
  $badgeText.FontSize = 10
  $badgeText.FontWeight = 'Bold'
  $badgeText.Foreground = '#8C8790'
  $badgeText.HorizontalAlignment = 'Center'
  $badgeText.VerticalAlignment = 'Center'
  $badgeText.TextAlignment = 'Center'
  $badge.Child = $badgeText

  $detail = New-Object System.Windows.Controls.TextBlock
  $detail.FontSize = 12
  $detail.Foreground = '#758198'
  $detail.TextWrapping = 'Wrap'
  $detail.Margin = '0,5,0,0'
  $detail.Visibility = 'Collapsed'
  [System.Windows.Controls.Grid]::SetRow($detail, 1)
  [System.Windows.Controls.Grid]::SetColumn($detail, 1)
  [System.Windows.Controls.Grid]::SetColumnSpan($detail, 3)
  $grid.Children.Add($detail) | Out-Null
  $Rows[$name] = [pscustomobject]@{ Dot = $dot; Badge = $badge; Text = $badgeText; Actions = $actionPanel; HasActions = ($actions.Count -gt 0); Card = $card; Detail = $detail }
  $stack.Children.Add($card) | Out-Null
}

$footer = New-Object System.Windows.Controls.StackPanel
$footer.Orientation = 'Horizontal'
$footer.HorizontalAlignment = 'Right'
$footer.Margin = '0,12,0,0'
[System.Windows.Controls.Grid]::SetRow($footer, 3)
$root.Children.Add($footer) | Out-Null
$toolboxButton = New-Object System.Windows.Controls.Button
$toolboxButton.Content = 'Open Toolbox Folder'
$toolboxButton.Padding = '14,7'
$toolboxButton.Background = '#F5F3FF'
$toolboxButton.Foreground = '#5753C8'
$toolboxButton.BorderBrush = '#D6D0FF'
$toolboxButton.BorderThickness = 1
$toolboxButton.FontSize = 12
$toolboxButton.FontWeight = 'SemiBold'
$toolboxButton.Cursor = 'Hand'
$toolboxButton.Add_Click({ Start-Process explorer.exe -ArgumentList 'C:\SandboxToolbox' | Out-Null })
$footer.Children.Add($toolboxButton) | Out-Null

function Format-StepDetails {
  param($Entry)
  if ($Entry.Status -ne 'INSTALLING') { return [string]$Entry.Message }
  $elapsed = [TimeSpan]::Zero
  try { $elapsed = [DateTime]::UtcNow - [DateTime]::Parse([string]$Entry.StartedUtc).ToUniversalTime() } catch {}
  $time = '{0:00}:{1:00}' -f [Math]::Floor($elapsed.TotalMinutes), $elapsed.Seconds
  $phase = if ($Entry.Phase) { [string]$Entry.Phase } else { 'Working' }
  if ($phase -eq 'Downloading' -or $phase -eq 'Downloaded') {
    $received = [long]$Entry.BytesReceived
    $total = [long]$Entry.TotalBytes
    if ($total -gt 0) {
      $percent = [Math]::Min(100, [Math]::Floor(100.0 * $received / $total))
      return ('{0} · {1:N1} / {2:N1} MB ({3}%) · {4}' -f $phase, ($received / 1MB), ($total / 1MB), $percent, $time)
    }
    return ('{0} · {1:N1} MB received · {2}' -f $phase, ($received / 1MB), $time)
  }
  return "$phase · $time"
}

function Refresh-State {
  # Recover gracefully if the bundled icon was temporarily unavailable at startup.
  if (-not $window.Icon -and (Test-Path -LiteralPath $IconPath)) {
    try {
      $window.Icon = [System.Windows.Media.Imaging.BitmapFrame]::Create([System.Uri]::new($IconPath))
      $markImage = New-Object System.Windows.Controls.Image
      $markImage.Source = $window.Icon
      $markImage.Width = 56
      $markImage.Height = 56
      $markImage.Stretch = 'Uniform'
      $mark.Child = $markImage
    } catch {}
  }
  $ready = 0
  $failedNames = @()
  $activeCount = 0
  foreach ($name in $Names) {
    $statePath = Join-Path $StateDirectory ($StepMap[$name] + '.json')
    if (Test-Path -LiteralPath $statePath) {
      try {
        $candidate = Read-BmsJsonFile -Path $statePath
        if ($candidate.Name -eq $name) { $script:Latest[$name] = $candidate }
      } catch {}
    }
    $entry = if ($script:Latest.ContainsKey($name)) { $script:Latest[$name] } else { $null }
    $state = if ($entry) { [string]$entry.Status } else { 'PENDING' }
    $row = $Rows[$name]
    $row.Actions.Visibility = 'Collapsed'
    if ($state -eq 'INSTALLING') {
      $activeCount++
      $row.Dot.Fill = '#5EA8FF'; $row.Badge.Background = '#E7F2FF'; $row.Text.Foreground = '#357ABF'; $row.Text.Text = 'WORKING'
    } elseif ($state -eq 'READY') {
      $ready++; $row.Dot.Fill = '#65D6B0'; $row.Badge.Background = '#E5F8F1'; $row.Text.Foreground = '#2E8B70'; $row.Text.Text = 'READY'
      if ($row.HasActions) { $row.Actions.Visibility = 'Visible' }
    } elseif ($state -eq 'FAILED') {
      $failedNames += $name
      $row.Dot.Fill = '#FF8A7A'; $row.Badge.Background = '#FFF0ED'; $row.Text.Foreground = '#C85A4D'; $row.Text.Text = 'FAILED'
    } else {
      $activeCount++
      $row.Dot.Fill = '#C9C5BD'; $row.Badge.Background = '#F3F0EA'; $row.Text.Foreground = '#8C8790'; $row.Text.Text = 'PENDING'
    }
    $row.Detail.Text = if ($entry) { Format-StepDetails $entry } else { '' }
    $row.Detail.Visibility = if ($row.Detail.Text) { 'Visible' } else { 'Collapsed' }
    $row.Card.ToolTip = $row.Detail.Text

    $retryButton = $RetryButtons[$name]
    if ($retryButton) {
      if ($state -eq 'FAILED' -and $RetryMap.ContainsKey([string]$name)) {
        $retryButton.Visibility = 'Visible'
        $retryRunning = $false
        if ($RetryProcesses.ContainsKey($name)) {
          if ($RetryProcesses[$name].HasExited) { $RetryProcesses[$name].Dispose(); $RetryProcesses.Remove($name) }
          else { $retryRunning = $true }
        }
        $blocked = $retryRunning -or (Test-BmsStepLocked -Id $StepMap[$name]) -or (@(Get-BmsActiveOperations -Id $StepMap[$name]).Count -gt 0)
        $retryButton.IsEnabled = -not $blocked
        $retryButton.ToolTip = if ($blocked) { 'The previous attempt is still running. Retry is available after it exits.' } else { 'Try this tool again.' }
      } else { $retryButton.Visibility = 'Collapsed' }
    }
  }
  $progress.Value = $ready
  $counter.Text = "$ready / $($Names.Count) ready"
  if ($ready -eq $Names.Count) {
    $title.Text = 'Your sandbox is ready!'
    $subtitle.Text = 'Everything finished successfully. Time to play.'
  } elseif ($activeCount -gt 0) {
    $title.Text = 'Building your sandbox...'
    $subtitle.Text = if ($failedNames.Count -gt 0) { 'Other tools are still running. You can retry completed failed steps.' } else { 'Follow each download and installation below.' }
  } else {
    $title.Text = 'Your sandbox is ready with a few bumps.'
    $firstFailure = [string]$failedNames[0]
    $subtitle.Text = "$($firstFailure): $($script:Latest[$firstFailure].Message)"
  }
}

Refresh-State
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromSeconds(1)
$timer.Add_Tick({ Refresh-State })
$timer.Start()
$window.ShowDialog() | Out-Null
`;
}
