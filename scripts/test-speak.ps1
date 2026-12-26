# Asks for the Jarvis token, calls the live speak function once and plays the MP3.
# Uses real ElevenLabs credits (about one per character).
# Run: powershell -STA -ExecutionPolicy Bypass -File scripts\test-speak.ps1
param([string]$Text = 'Namaste! Main Jarvis hoon. Aapki awaaz wali setup taiyaar hai.')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, PresentationCore

$ref = (Get-Content (Join-Path $PSScriptRoot '..\supabase\.temp\project-ref') -Raw).Trim()

$form = New-Object Windows.Forms.Form -Property @{
  Text = 'Jarvis: voice test'; ClientSize = '460,130'; StartPosition = 'CenterScreen'
  TopMost = $true; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; MinimizeBox = $false
  Font = New-Object Drawing.Font('Segoe UI', 10)
}
$form.Controls.Add((New-Object Windows.Forms.Label -Property @{ Text = 'Jarvis token (password manager se paste karo)'; Left = 16; Top = 12; Width = 428; Height = 22 }))
$box = New-Object Windows.Forms.TextBox -Property @{ Left = 16; Top = 36; Width = 428; UseSystemPasswordChar = $true }
$ok = New-Object Windows.Forms.Button -Property @{ Text = 'Suno'; Left = 350; Top = 80; Width = 94; Height = 34; DialogResult = 'OK' }
$form.Controls.AddRange(@($box, $ok))
$form.AcceptButton = $ok
$form.Add_Shown({ $form.Activate(); $box.Focus() })
if ($form.ShowDialog() -ne 'OK' -or -not $box.Text.Trim()) { Write-Host 'Cancelled.'; exit 1 }

$file = Join-Path $env:TEMP 'jarvis-test.mp3'
try {
  $res = Invoke-WebRequest -UseBasicParsing -Method Post -TimeoutSec 90 -OutFile $file -PassThru `
    -Uri "https://$ref.supabase.co/functions/v1/speak" `
    -Headers @{ Authorization = "Bearer $($box.Text.Trim())" } `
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
