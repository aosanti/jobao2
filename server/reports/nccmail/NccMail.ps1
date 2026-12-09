# Save "NCC Email Digest run at ..." mails from Outlook Inbox\Nutanix\NCC-Check
# to ReviewLog\<BE year>\<dd-MM-BE year>\ as CSV (plus any attachments).
# Requires classic Outlook. Run as the same user as Outlook (not "as administrator").
param(
    [string]$Root     = 'E:\DATA-Server_ AO\ISO-271001\Nutanix\ReviewLog',
    [string]$Mailbox  = 'santi.s',
    [string]$Subject  = 'NCC Email Digest run at',
    [int]$DaysBack    = 1,      # 1 = mails from yesterday and today
    [switch]$ListOnly           # show matching mails, write nothing
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Root)) { throw "Destination not found: $Root" }

$outlook = New-Object -ComObject Outlook.Application
$ns = $outlook.GetNamespace('MAPI')

# Pick the mailbox whose name starts with $Mailbox, otherwise the default one
$store = $ns.Stores | Where-Object { $_.DisplayName -like "$Mailbox*" } | Select-Object -First 1
if ($store) { $inbox = $store.GetDefaultFolder(6) } else { $inbox = $ns.GetDefaultFolder(6) }
$folder = $inbox.Folders.Item('Nutanix').Folders.Item('NCC-Check')

$items = $folder.Items
$items.Sort('[ReceivedTime]', $true)    # newest first
$since = (Get-Date).Date.AddDays(-$DaysBack)
$saved = 0

foreach ($mail in $items) {
    if ($mail.Class -ne 43) { continue }            # 43 = mail item
    $time = $mail.ReceivedTime
    if ($time -lt $since) { break }
    if ($mail.Subject -notlike "*$Subject*") { continue }

    # Buddhist year, independent of the Windows regional setting
    $year  = $time.Year + 543
    $day   = '{0:00}-{1:00}-{2}' -f $time.Day, $time.Month, $year
    $stamp = '{0:0000}{1:00}{2:00}_{3:00}{4:00}{5:00}' -f $year, $time.Month, $time.Day, $time.Hour, $time.Minute, $time.Second
    $id    = $mail.EntryID.Substring($mail.EntryID.Length - 12)

    $dir = Join-Path (Join-Path $Root "$year") $day
    $csv = Join-Path $dir "NCC_${stamp}_$id.csv"
    if (Test-Path -LiteralPath $csv) { continue }   # already saved

    if ($ListOnly) { "Would save: $($mail.Subject) -> $csv"; continue }

    New-Item -ItemType Directory -Path $dir -Force | Out-Null

    foreach ($att in @($mail.Attachments)) {
        $att.SaveAsFile((Join-Path $dir "${stamp}_${id}_$($att.FileName)"))
    }

    $received = '{0} {1:00}:{2:00}:{3:00}' -f $day, $time.Hour, $time.Minute, $time.Second
    $lineNo = 0
    $rows = foreach ($line in ($mail.Body -split "`r?`n")) {
        if (-not $line.Trim()) { continue }
        $lineNo++
        $text = $line.Trim()
        if ($text -match '^[=+\-@]') { $text = "'" + $text }   # keep Excel from reading it as a formula
        [pscustomobject]@{
            Received = $received
            From     = $mail.SenderName
            Subject  = $mail.Subject
            LineNo   = $lineNo
            Text     = $text
        }
    }
    if (-not $rows) {
        $rows = [pscustomobject]@{ Received = $received; From = $mail.SenderName; Subject = $mail.Subject; LineNo = 0; Text = '' }
    }

    # The CSV is written last: its presence marks the mail as done
    $rows | Export-Csv -LiteralPath $csv -NoTypeInformation -Encoding UTF8
    $saved++
    "Saved: $csv"
}

"Done. New mails saved: $saved"
