param([string]$Root = (Join-Path $PSScriptRoot '..\validation-output\powershell'))
$ErrorActionPreference = 'Stop'
$failures = 0
$checked = 0

function Test-PowerShellSource {
    param([string]$Source, [string]$Name)
    $tokens = $null
    $errors = $null
    $ast = [System.Management.Automation.Language.Parser]::ParseInput($Source, [ref]$tokens, [ref]$errors)
    foreach ($parseError in $errors) {
        Write-Host ("{0}:{1}:{2} {3}" -f $Name, $parseError.Extent.StartLineNumber, $parseError.Extent.StartColumnNumber, $parseError.Message)
        $script:failures++
    }
    $script:checked++
    if ($errors.Count -eq 0) {
        $calls = $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.CommandAst] -and $node.GetCommandName() -eq 'Invoke-BmsCommand' }, $true)
        foreach ($call in $calls) {
            for ($i = 1; $i -lt ($call.CommandElements.Count - 1); $i++) {
                $parameter = $call.CommandElements[$i]
                $argument = $call.CommandElements[$i + 1]
                if ($parameter -is [System.Management.Automation.Language.CommandParameterAst] -and $parameter.ParameterName -eq 'Code' -and $argument -is [System.Management.Automation.Language.StringConstantExpressionAst]) {
                    Test-PowerShellSource -Source $argument.Value -Name ($Name + ':worker')
                }
            }
        }
    }
}

foreach ($file in Get-ChildItem -LiteralPath $Root -Filter '*.ps1' -Recurse) {
    Test-PowerShellSource -Source ([IO.File]::ReadAllText($file.FullName)) -Name $file.FullName
}
foreach ($file in Get-ChildItem -LiteralPath $Root -Filter '*.wsb' -Recurse) {
    [xml]$document = [IO.File]::ReadAllText($file.FullName)
    $command = [string]$document.Configuration.LogonCommand.Command
    if ($command -match '-EncodedCommand\s+([A-Za-z0-9+/=]+)') {
        $bootstrap = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1]))
    } elseif ($command -match '(?s)-Command "(.*)"$') {
        $bootstrap = $Matches[1]
    } else {
        throw "No inspectable bootstrap command in $($file.Name)."
    }
    Test-PowerShellSource -Source $bootstrap -Name ($file.FullName + ':LogonCommand')
}
if ($checked -eq 0) { throw 'No PowerShell scripts were generated for validation.' }
if ($failures -gt 0) { throw "$failures PowerShell syntax errors across $checked sources." }
Write-Host ("Validated {0} PowerShell sources with PowerShell {1}." -f $checked, $PSVersionTable.PSVersion)
