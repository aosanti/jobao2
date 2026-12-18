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

# Today's folder (Buddhist year, as NccMail.ps1 names it) and the four empty CSV files of the review.
# The destination is the one written in NccMail.ps1. A file that is already there is never replaced.
try {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'NccMail.ps1'), [ref]$null, [ref]$null)
    $root = ($ast.ParamBlock.Parameters | Where-Object { $_.Name.VariablePath.UserPath -eq 'Root' }).DefaultValue.Value
    $now = Get-Date
    $year = $now.Year + 543
    $folder = [IO.Path]::Combine($root, "$year", ('{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $year))
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    if (-not (Test-Path -LiteralPath $folder)) { throw "Could not create $folder" }
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    foreach ($name in 'Alerts_log', 'Audit_log', 'Events-LogSystem_log', 'Events-User_Access_log') {
        $file = Join-Path $folder "${name}_$date.csv"
        if (Test-Path -LiteralPath $file) { Write-Host "Already there: $file" }
        else { [IO.File]::Create($file).Dispose(); Write-Host "Created: $file" }
    }
}
catch { Write-Host "ERROR (today's folder): $($_.Exception.Message)" -ForegroundColor Red }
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

# Opens this year's folder (Buddhist year) of the ReviewLog destination written in NccMail.ps1. The year folder is
# made when it is not there yet.
$yearOpen = Join-Path $dir 'open-year.ps1'
Set-Content -LiteralPath $yearOpen -Encoding UTF8 -Value @'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'NccMail.ps1'), [ref]$null, [ref]$null)
    $root = ($ast.ParamBlock.Parameters | Where-Object { $_.Name.VariablePath.UserPath -eq 'Root' }).DefaultValue.Value
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $folder = [IO.Path]::Combine($root, "$((Get-Date).Year + 543)")
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    Start-Process explorer.exe -ArgumentList "`"$folder`""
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

    # One blank page, so that the placeholder opens in any PDF viewer; replace it with the exported log.
    $objects = '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>'
    $pdf = "%PDF-1.4`n"
    $offsets = foreach ($i in 0..2) { $pdf.Length; $pdf += "$($i + 1) 0 obj`n$($objects[$i])`nendobj`n" }
    $xref = $pdf.Length
    $pdf += "xref`n0 4`n0000000000 65535 f `n"
    foreach ($offset in $offsets) { $pdf += ("{0:0000000000} 00000 n `n" -f $offset) }
    $pdf += "trailer`n<</Size 4/Root 1 0 R>>`nstartxref`n$xref`n%%EOF`n"
    $blank = [Text.Encoding]::ASCII.GetBytes($pdf)

    # The files of today's review. A file that is already there is never replaced.
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    foreach ($name in 'Cacti-Log_System', 'Cacti-user-login-History_1', 'Cacti-user-login-History_2', 'Cacti-View-User-Log-Fail_1', 'Cacti-View-User-Log-Fail_2') {
        $file = Join-Path $folder "${name}_$date.pdf"
        if (-not (Test-Path -LiteralPath $file)) { [IO.File]::WriteAllBytes($file, $blank) }
    }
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

# Opens the Nutanix login page in Firefox
$firefox = Join-Path $dir 'nutanix-firefox.ps1'
Set-Content -LiteralPath $firefox -Encoding UTF8 -Value @'
$url = 'https://cloud-mgmt.cmu.ac.th:9440/ui/iam/login?'
$shell = New-Object -ComObject WScript.Shell
$exe = @(
    (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe' -ErrorAction SilentlyContinue).'(default)',
    (Get-ItemProperty 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe' -ErrorAction SilentlyContinue).'(default)',
    "$env:ProgramFiles\Mozilla Firefox\firefox.exe",
    "${env:ProgramFiles(x86)}\Mozilla Firefox\firefox.exe"
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if ($exe) { Start-Process -FilePath $exe -ArgumentList $url }
else { $null = $shell.Popup('Firefox was not found on this PC.', 0, 'Nutanix', 48) }
'@

# Creates <Buddhist year>\<dd-MM-yyyy>\Nutanix-2025_DP under Protection-Status and the two empty Nutanix CSV files,
# then opens the folder. Change $root here if the folder moves.
$protection = Join-Path $dir 'protection-folder.ps1'
Set-Content -LiteralPath $protection -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\BACKUP-SERVER\Backup-Checklist\ใช้งานจริง ISO-271001\Protection-Status'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $now = Get-Date
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    $folder = [IO.Path]::Combine($root, "$($now.Year + 543)", $date, 'Nutanix-2025_DP')
    New-Item -ItemType Directory -Path $folder -Force | Out-Null

    # A file that is already there is never replaced
    foreach ($name in 'Nutanix-2025_PD-VM-Count_BKUP', 'Prism_Nutanix-2025_Event_Log') {
        $file = Join-Path $folder "${name}_$date.csv"
        if (-not (Test-Path -LiteralPath $file)) { [IO.File]::Create($file).Dispose() }
    }
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'Protection-Status folder', 16) }
'@

# Creates <Buddhist year>\<dd-MM-yyyy> under Daily_Nutanix-PC_LogUserAccess and the four empty CSV files of the
# Prism Central review, then opens the folder. Change $root here if the folder moves.
$prism = Join-Path $dir 'prism-folder.ps1'
Set-Content -LiteralPath $prism -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Nutanix\Daily_Nutanix-PC_LogUserAccess'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $now = Get-Date
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    $folder = [IO.Path]::Combine($root, "$($now.Year + 543)", $date)
    New-Item -ItemType Directory -Path $folder -Force | Out-Null

    # A file that is already there is never replaced
    foreach ($name in 'Alerts', 'Events-log', 'Events-User-Access-log', 'Audit-log') {
        $file = Join-Path $folder "${name}_$date.csv"
        if (-not (Test-Path -LiteralPath $file)) { [IO.File]::Create($file).Dispose() }
    }
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'Nutanix Prism folder', 16) }
'@

# Creates <Buddhist year>\<dd-MM-yyyy> under the daily Firewall and User-ID check folder and the empty CSV files,
# then opens the folder. Change $root here if the folder moves.
$fwDaily = Join-Path $dir 'firewall-daily-folder.ps1'
Set-Content -LiteralPath $fwDaily -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Paloalto\ReviewLog-Daily\ผลการตรวจเช็ค Firewall User-ID Status login'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $now = Get-Date
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    $folder = [IO.Path]::Combine($root, "$($now.Year + 543)", $date)
    New-Item -ItemType Directory -Path $folder -Force | Out-Null

    # A file that is already there is never replaced
    $names = foreach ($device in 'PA-5250', 'PA-5410') {
        "${device}_System-log", "${device}_Traffice-log", "${device}_User-Access-system-log", "User-ID-VsysAll_${device}"
    }
    foreach ($name in $names) {
        $file = Join-Path $folder "${name}_$date.csv"
        if (-not (Test-Path -LiteralPath $file)) { [IO.File]::Create($file).Dispose() }
    }

    # The log filters used during the check
    $command = Join-Path $folder 'Command.txt'
    if (-not (Test-Path -LiteralPath $command)) {
        Set-Content -LiteralPath $command -Encoding UTF8 -Value @(
            "(user.src neq '')",
            "",
            "Monitor user User-ID",
            "core firewall (vsys1)",
            "vdi firewall (vsys2)",
            "wifi firewall (vsys5)",
            "",
            "command: ( description contains 'logged' )",
            "",
            "-------------------------------------",
            "ตรวจเช็ค system log",
            "( severity eq 'critical' )",
            "",
            "( severity eq 'high' )",
            "",
            "( severity eq 'medium' )"
        )
    }
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'Firewall daily folder', 16) }
'@

# Creates <Buddhist year>\<dd-MM-yyyy> under the folder of the log server check, then opens it. Change $root here if
# the folder moves.
$fwLog = Join-Path $dir 'firewall-log-folder.ps1'
Set-Content -LiteralPath $fwLog -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\ISO-271001\Paloalto\Check-FW-to-Log-Server-10.8.8.100'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $now = Get-Date
    $folder = [IO.Path]::Combine($root, "$($now.Year + 543)", ('{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year))
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'Firewall log folder', 16) }
'@

# Opens WinSCP for the log server: the Desktop shortcut of that name when there is one, otherwise WinSCP itself
# (which uses the saved site of that name, or asks for the password). No password is kept here.
$winscp = Join-Path $dir 'winscp-logserver.ps1'
Set-Content -LiteralPath $winscp -Encoding UTF8 -Value @'
$server = 'santi@10.8.8.100'
$shell = New-Object -ComObject WScript.Shell
try {
    $ErrorActionPreference = 'Stop'
    $desktops = [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory')
    $link = Get-ChildItem -LiteralPath ($desktops | Where-Object { $_ }) -Filter '*.lnk' -ErrorAction SilentlyContinue |
        Where-Object { $_.BaseName -like "*$server*" } | Select-Object -First 1
    if ($link) { Start-Process -FilePath $link.FullName; return }
    $exe = @(
        (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\WinSCP.exe' -ErrorAction SilentlyContinue).'(default)',
        "${env:ProgramFiles(x86)}\WinSCP\WinSCP.exe",
        "$env:ProgramFiles\WinSCP\WinSCP.exe",
        "$env:LOCALAPPDATA\Programs\WinSCP\WinSCP.exe"
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
    if ($exe) { Start-Process -FilePath $exe -ArgumentList $server }
    else { $null = $shell.Popup('WinSCP was not found on this PC.', 0, 'WinSCP', 48) }
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'WinSCP', 16) }
'@

# Creates <Buddhist year>\HPE-Primera-Stroage\<Buddhist year>\<dd-MM-yyyy> under the HPC backup checklist folder and
# opens it. Change $root here if the folder moves.
$primera = Join-Path $dir 'primera-folder.ps1'
Set-Content -LiteralPath $primera -Encoding UTF8 -Value @'
$root = 'E:\DATA-Server_ AO\Work-JobsCMU\Server-Info\HPC\BackupHPC-Checklist'
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
try {
    # A wrong or missing drive must not silently create a new folder tree
    if (-not (Test-Path -LiteralPath $root)) { throw "Folder not found: $root" }
    $now = Get-Date
    $year = "$($now.Year + 543)"
    $date = '{0:00}-{1:00}-{2}' -f $now.Day, $now.Month, $now.Year
    $folder = [IO.Path]::Combine($root, $year, 'HPE-Primera-Stroage', $year, $date)
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    if (-not (Test-Path -LiteralPath $folder)) { throw "Could not create $folder" }
    Start-Process explorer.exe -ArgumentList "`"$folder`""
}
catch { $null = $shell.Popup("ERROR: $($_.Exception.Message)", 0, 'HPE Primera folder', 16) }
'@

# Opens the HPE Primera & 3PAR login page in Google Chrome
$primeraChrome = Join-Path $dir 'primera-chrome.ps1'
Set-Content -LiteralPath $primeraChrome -Encoding UTF8 -Value @'
$url = 'https://10.90.7.217:8443/#/login'
$shell = New-Object -ComObject WScript.Shell
$exe = @(
    (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)',
    (Get-ItemProperty 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)',
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if ($exe) { Start-Process -FilePath $exe -ArgumentList $url }
else { $null = $shell.Popup('Google Chrome was not found on this PC.', 0, 'HPE Primera', 48) }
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
Register-Link 'HKCU:\Software\Classes\nccroot' $yearOpen '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\cactifolder' $cacti '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\cactiroot' $cactiRoot '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\paloroot' $paloRoot '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\nutanixfirefox' $firefox '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\protectionfolder' $protection '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\prismfolder' $prism '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\fwdailyfolder' $fwDaily '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\fwlogfolder' $fwLog '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\winscpfwlog' $winscp '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\primerafolder' $primera '-WindowStyle Hidden'
Register-Link 'HKCU:\Software\Classes\primerachrome' $primeraChrome '-WindowStyle Hidden'

Write-Host "Installed in $dir" -ForegroundColor Green
Write-Host 'Go back to the web page and press Run.'
