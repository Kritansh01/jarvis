# Calls the live speak function once with the token saved by new-token.ps1 and plays the MP3.
# Uses real ElevenLabs credits (about one per character).
# Run: powershell -STA -ExecutionPolicy Bypass -File scripts\test-speak.ps1
# With -Briefing it plays today's morning briefing instead.
param([string]$Text = 'Namaste! Main Jarvis hoon. Aapki awaaz wali setup taiyaar hai.', [switch]$Briefing)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms, PresentationCore

$ref = (Get-Content (Join-Path $PSScriptRoot '..\supabase\.temp\project-ref') -Raw).Trim()

$saved = Join-Path $PSScriptRoot '..\.local\jarvis-token.txt'
if (-not (Test-Path $saved)) { Write-Host 'No saved token. Run scripts\new-token.ps1 first.'; exit 1 }
$secure = (Get-Content $saved -Raw).Trim() | ConvertTo-SecureString
$token = (New-Object Management.Automation.PSCredential('jarvis', $secure)).GetNetworkCredential().Password

$file = Join-Path $env:TEMP 'jarvis-test.mp3'
try {
  $res = Invoke-WebRequest -UseBasicParsing -Method Post -TimeoutSec 90 -OutFile $file -PassThru `
    -Uri "https://$ref.supabase.co/functions/v1/$(if ($Briefing) { 'briefing' } else { 'speak' })" `
    -Headers @{ Authorization = "Bearer $token" } `
    -ContentType 'application/json; charset=utf-8' `
    -Body ([Text.Encoding]::UTF8.GetBytes((@{ text = $Text } | ConvertTo-Json)))
} catch {
  $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'no response' }
  Write-Host "FAILED: $status"; exit 1
}
Write-Host "OK: HTTP $($res.StatusCode), $($res.Headers['Content-Type']), $((Get-Item $file).Length) bytes"

$player = New-Object Windows.Media.MediaPlayer
$player.Open([Uri]$file)
for ($i = 0; $i -lt 50 -and -not $player.NaturalDuration.HasTimeSpan; $i++) { Start-Sleep -Milliseconds 100; [Windows.Forms.Application]::DoEvents() }
if (-not $player.NaturalDuration.HasTimeSpan) { Write-Host "Could not play it here. Open $file"; exit 1 }
$player.Play()
Start-Sleep -Milliseconds ([int]$player.NaturalDuration.TimeSpan.TotalMilliseconds + 500)
$player.Close()
Write-Host "Played. File: $file"
