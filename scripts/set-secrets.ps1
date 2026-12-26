# Opens a window for the ElevenLabs key and saves the ElevenLabs settings in Supabase.
# The key is never printed. The Jarvis token is separate: see new-token.ps1.
# Run: powershell -STA -ExecutionPolicy Bypass -File scripts\set-secrets.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Set-Location (Split-Path $PSScriptRoot -Parent)

function Show-Note([string]$Text, [string]$Icon) {
  $owner = New-Object Windows.Forms.Form -Property @{ TopMost = $true }
  [void][Windows.Forms.MessageBox]::Show($owner, $Text, 'Jarvis', 'OK', $Icon)
  $owner.Dispose()
}

$form = New-Object Windows.Forms.Form -Property @{
  Text = 'Jarvis: secrets'; ClientSize = '460,270'; StartPosition = 'CenterScreen'
  TopMost = $true; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; MinimizeBox = $false
  Font = New-Object Drawing.Font('Segoe UI', 10)
}
function Add-Field([string]$Label, [int]$Top, [string]$Value, [bool]$Hidden) {
  $form.Controls.Add((New-Object Windows.Forms.Label -Property @{ Text = $Label; Left = 16; Top = $Top; Width = 428; Height = 22 }))
  $box = New-Object Windows.Forms.TextBox -Property @{ Left = 16; Top = $Top + 24; Width = 428; Text = $Value; UseSystemPasswordChar = $Hidden }
  $form.Controls.Add($box)
  return $box
}
$keyBox = Add-Field 'ElevenLabs API key (sk_ se shuru hoti hai)' 12 '' $true
$voiceBox = Add-Field 'Voice ID (Rudra)' 76 'vIdhHAZdn1bGjKe1dFw8' $false
$modelBox = Add-Field 'Model ID' 140 'eleven_multilingual_v2' $false
$save = New-Object Windows.Forms.Button -Property @{ Text = 'Save'; Left = 248; Top = 218; Width = 94; Height = 34; DialogResult = 'OK' }
$cancel = New-Object Windows.Forms.Button -Property @{ Text = 'Cancel'; Left = 350; Top = 218; Width = 94; Height = 34; DialogResult = 'Cancel' }
$form.Controls.AddRange(@($save, $cancel))
$form.AcceptButton = $save; $form.CancelButton = $cancel
$form.Add_Shown({ $form.Activate(); $keyBox.Focus() })

while ($true) {
  if ($form.ShowDialog() -ne 'OK') { Write-Host 'Cancelled. Nothing was saved.'; exit 1 }
  $values = @($keyBox, $voiceBox, $modelBox) | ForEach-Object { $_.Text.Trim() }
  # ElevenLabs keys start with sk_. The key ID shown in the list does not, and does not work.
  if ($values[0] -notmatch '^sk_[A-Za-z0-9]{20,}$') {
    Show-Note "Ye asli key nahi hai, shayad key ID hai.`n`nAsli key 'sk_' se shuru hoti hai aur sirf nayi key banate waqt dikhti hai." 'Warning'
    $keyBox.Clear(); continue
  }
  if ($values[1] -match '^[A-Za-z0-9]+$' -and $values[2] -match '^[a-z0-9_]+$') { break }
  Show-Note 'Voice ID ya model ID sahi nahi lag raha. Dobara check karo.' 'Warning'
}

$lines = @("ELEVENLABS_API_KEY=$($values[0])", "ELEVENLABS_VOICE_ID=$($values[1])", "ELEVENLABS_MODEL_ID=$($values[2])")
# The CLI reads a file, so the values never appear on a command line. The file is always deleted.
$file = [IO.Path]::GetTempFileName()
try {
  [IO.File]::WriteAllLines($file, $lines)
  Write-Host 'Saving to Supabase...'
  & npx.cmd supabase secrets set --env-file $file --yes | Out-Null
  $code = $LASTEXITCODE
} finally {
  Remove-Item $file -Force
}
if ($code -ne 0) { Show-Note 'Supabase mein save nahi hua. Terminal mein error dekho.' 'Error'; exit 1 }

Write-Host 'Secrets saved.'
Show-Note 'ElevenLabs settings save ho gayi.' 'Information'
