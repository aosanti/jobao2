@echo off
rem Installs NccMail for the current Windows user and registers the "nccmail:" link used by the web page.
rem Run it normally (not "as administrator"): NccMail.ps1 must run as the same user as Outlook.
set "NCC_SELF=%~f0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$p = [IO.File]::ReadAllText($env:NCC_SELF) -split '(?m)^#=(?:SETUP|NCCMAIL)=\r?\n'; iex $p[1]"
pause
exit /b
#=SETUP=
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'NccMail'
New-Item -ItemType Directory -Path $dir -Force | Out-Null

# Keep the previous script in case it was edited on this PC
$script = Join-Path $dir 'NccMail.ps1'
if (Test-Path -LiteralPath $script) { Copy-Item -LiteralPath $script -Destination "$script.bak" -Force }
Set-Content -LiteralPath $script -Value $p[2] -Encoding UTF8

# Keeps the window open so the result can be read
$run = Join-Path $dir 'run.ps1'
Set-Content -LiteralPath $run -Encoding UTF8 -Value @'
$Host.UI.RawUI.WindowTitle = 'NccMail'
try { & (Join-Path $PSScriptRoot 'NccMail.ps1') }
catch { Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red }
Read-Host 'Press Enter to close'
'@

# Opens today's folder, using the destination written in NccMail.ps1
$open = Join-Path $dir 'open.ps1'
Set-Content -LiteralPath $open -Encoding UTF8 -Value @'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'NccMail.ps1'), [ref]$null, [ref]$null)
    $root = ($ast.ParamBlock.Parameters | Where-Object { $_.Name.VariablePath.UserPath -eq 'Root' }).DefaultValue.Value
    $now = Get-Date
    $year = $now.Year + 543
    $folder = [IO.Path]::Combine($root, "$year", ('{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $year))
    if (Test-Path -LiteralPath $folder) { Start-Process explorer.exe -ArgumentList "`"$folder`"" }
    else { $null = $shell.Popup("Today's folder was not found. Run NccMail.ps1 (step 1) first.`n$folder", 0, 'NccMail', 48) }
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'NccMail', 16) }
'@

# Creates today's Cacti review folder (Buddhist year) and opens it. Change $root here if the folder moves.
$cacti = Join-Path $dir 'cacti-folder.ps1'
Set-Content -LiteralPath $cacti -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Cacit\Review-log'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    $now = Get-Date
    $year = $now.Year + 543
    $folder = [IO.Path]::Combine($root, "$year", ('{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $year))
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    if (-not (Test-Path -LiteralPath $folder)) { throw "Could not create $folder" }
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'Cacti folder', 16) }
'@

# Opens the Cacti Review-log folder itself (nothing is created)
$cactiRoot = Join-Path $dir 'cacti-root.ps1'
Set-Content -LiteralPath $cactiRoot -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Cacit\Review-log'
$shell = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $root) { Start-Process explorer.exe -ArgumentList "`"$root`"" }
else { $null = $shell.Popup("Folder not found: $root", 0, 'Cacti folder', 16) }
'@

# Opens the Firewall/IPS ReviewLog folder (nothing is created)
$paloRoot = Join-Path $dir 'paloalto-root.ps1'
Set-Content -LiteralPath $paloRoot -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Paloalto\ReviewLog'
$shell = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $root) { Start-Process explorer.exe -ArgumentList "`"$root`"" }
else { $null = $shell.Popup("Folder not found: $root", 0, 'Firewall folder', 16) }
'@

# Nothing from a link is put on the command line
$exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
function Register-Link($key, $file, $options) {
    New-Item -Path "$key\shell\open\command" -Force | Out-Null
    Set-Item -Path $key -Value 'URL:NccMail'
    New-ItemProperty -Path $key -Name 'URL Protocol' -Value '' -Force | Out-Null
    Set-Item -Path "$key\shell\open\command" -Value "`"$exe`" $options -NoProfile -ExecutionPolicy Bypass -File `"$file`""
}
Register-Link 'HKCU:\Software\Classes\nccmail' $run ''
Register-Link 'HKCU:\Software\Classes\nccfolder' $open '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\cactifolder' $cacti '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\cactiroot' $cactiRoot '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\paloroot' $paloRoot '-WindowStyle Hidden'

Write-Host "Installed in $dir" -ForegroundColor Green
Write-Host 'Go back to the web page and press Run.'
