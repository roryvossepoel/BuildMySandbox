param(
    [string]$Fixtures = (Join-Path $PSScriptRoot '..\validation-output\powershell\transport')
)
$ErrorActionPreference = 'Stop'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('bms-transport-' + [Guid]::NewGuid().ToString('N'))

try {
    New-Item -Path $testRoot -ItemType Directory -Force | Out-Null
    foreach ($mode in @('base64', 'compact')) {
        $folder = Join-Path $Fixtures $mode
        [xml]$document = [IO.File]::ReadAllText((Join-Path $folder ('transport-' + $mode + '.wsb')))
        $command = [string]$document.Configuration.LogonCommand.Command
        if ($command.Length -ge 31000) { throw "$mode command exceeds its Windows character budget." }
        if ($mode -eq 'compact') {
            # This is a byte alphabet: Unicode case folding can leave its range.
            if ($command -cmatch '\$encoded = ''([\u0100-\u01ff]+)''') { $encodedPayload = $Matches[1] }
            else { throw 'The compact fixture did not use the fallback.' }
            $alphabet = [System.Collections.Generic.HashSet[char]]::new()
            foreach ($character in $encodedPayload.ToCharArray()) { [void]$alphabet.Add($character) }
            if ($alphabet.Count -ne 256) { throw 'The compact fixture must exercise all 256 encoded byte values.' }
        } elseif (-not $command.Contains('[Convert]::FromBase64String(')) {
            throw 'The small fixture must keep the original base64 transport.'
        }

        # Redirect only the bootstrap destination. The synthetic runner writes
        # an environment-selected marker; no real apps or Sandbox paths run.
        $prefix = 'powershell.exe '
        $rootAssignment = '$root = ''C:\SandboxToolbox'';'
        if (-not $command.StartsWith($prefix, [StringComparison]::Ordinal)) { throw 'Unexpected bootstrap executable.' }
        $rootOffset = $command.IndexOf($rootAssignment, [StringComparison]::Ordinal)
        if ($rootOffset -lt 0 -or $rootOffset -ne $command.LastIndexOf($rootAssignment, [StringComparison]::Ordinal)) {
            throw 'Expected exactly one bootstrap root assignment.'
        }
        $arguments = $command.Substring($prefix.Length).Replace($rootAssignment, '$root = $env:BMS_TRANSPORT_TEST_ROOT;')
        $caseRoot = Join-Path $testRoot $mode
        $markerPath = Join-Path $caseRoot 'marker.txt'
        $startInfo = New-Object Diagnostics.ProcessStartInfo
        $startInfo.FileName = Join-Path $PSHOME 'powershell.exe'
        $startInfo.Arguments = $arguments
        $startInfo.UseShellExecute = $false
        $startInfo.CreateNoWindow = $true
        $startInfo.RedirectStandardOutput = $true
        $startInfo.RedirectStandardError = $true
        $startInfo.EnvironmentVariables['BMS_TRANSPORT_TEST_ROOT'] = $caseRoot
        $startInfo.EnvironmentVariables['BMS_TRANSPORT_MARKER'] = $markerPath
        $process = New-Object Diagnostics.Process
        $process.StartInfo = $startInfo
        try {
            if (-not $process.Start()) { throw "$mode bootstrap did not start." }
            $stdout = $process.StandardOutput.ReadToEndAsync()
            $stderr = $process.StandardError.ReadToEndAsync()
            if (-not $process.WaitForExit(30000)) {
                $process.Kill() # This is only our controlled synthetic test process.
                throw "$mode bootstrap exceeded the test deadline."
            }
            if ($process.ExitCode -ne 0) { throw "$mode bootstrap exited with $($process.ExitCode): $($stderr.Result) $($stdout.Result)" }
        } finally { $process.Dispose() }

        $expectedRunner = [IO.File]::ReadAllText((Join-Path $folder 'runner.ps1'))
        $actualRunner = [IO.File]::ReadAllText((Join-Path $caseRoot 'runner.ps1'))
        if (-not [string]::Equals($expectedRunner, $actualRunner, [StringComparison]::Ordinal)) {
            throw "$mode transport changed the extracted runner text."
        }
        $expectedMarker = [IO.File]::ReadAllText((Join-Path $folder 'expected-marker.txt'))
        $actualMarker = [IO.File]::ReadAllText($markerPath)
        if (-not [string]::Equals($expectedMarker, $actualMarker, [StringComparison]::Ordinal)) {
            throw "$mode runner did not execute with its exact Unicode marker."
        }
        Write-Host "PASS: $mode WSB bootstrap survives XML and native PowerShell arguments, extracts the exact runner and executes its Unicode marker."
    }
} finally {
    Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
