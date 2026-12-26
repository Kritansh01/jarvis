# Opens a window for the OpenAI and Gemini keys and saves them in Supabase.
# A field left empty keeps the key that is already saved. The keys are never printed.
# Run: powershell -STA -ExecutionPolicy Bypass -File scripts\set-ai-keys.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Set-Location (Split-Path $PSScriptRoot -Parent)

function Show-Note([string]$Text, [string]$Icon) {
  $owner = New-Object Windows.Forms.Form -Property @{ TopMost = $true }
  [void][Windows.Forms.MessageBox]::Show($owner, $Text, 'Jarvis', 'OK', $Icon)
  $owner.Dispose()
}

$form = New-Object Windows.Forms.Form -Property @{
  Text = 'Jarvis: AI keys'; ClientSize = '460,220'; StartPosition = 'CenterScreen'
  TopMost = $true; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; MinimizeBox = $false
  Font = New-Object Drawing.Font('Segoe UI', 10)
}
function Add-Field([string]$Label, [int]$Top) {
  $form.Controls.Add((New-Object Windows.Forms.Label -Property @{ Text = $Label; Left = 16; Top = $Top; Width = 428; Height = 22 }))
  $box = New-Object Windows.Forms.TextBox -Property @{ Left = 16; Top = $Top + 24; Width = 428; UseSystemPasswordChar = $true }
  $form.Controls.Add($box)
  return $box
}
$openaiBox = Add-Field 'OpenAI API key, aapke liye (sk- se shuru hoti hai)' 12
$geminiBox = Add-Field 'Gemini API key, baaki users ke liye (abhi na ho to khaali chhodo)' 80
$save = New-Object Windows.Forms.Button -Property @{ Text = 'Save'; Left = 248; Top = 168; Width = 94; Height = 34; DialogResult = 'OK' }
$cancel = New-Object Windows.Forms.Button -Property @{ Text = 'Cancel'; Left = 350; Top = 168; Width = 94; Height = 34; DialogResult = 'Cancel' }
$form.Controls.AddRange(@($save, $cancel))
$form.AcceptButton = $save; $form.CancelButton = $cancel
$form.Add_Shown({ $form.Activate(); $openaiBox.Focus() })

while ($true) {
  if ($form.ShowDialog() -ne 'OK') { Write-Host 'Cancelled. Nothing was saved.'; exit 1 }
  $openai = $openaiBox.Text.Trim(); $gemini = $geminiBox.Text.Trim()
  if (-not $openai -and -not $gemini) { Show-Note 'Kam se kam ek key daalo.' 'Warning'; continue }
  if ($openai -and $openai -cnotmatch '^sk-[A-Za-z0-9_-]{20,}$') {
    Show-Note "OpenAI key 'sk-' se shuru hoti hai. ElevenLabs wali key (sk_) yahan mat daalna." 'Warning'
    $openaiBox.Clear(); continue
  }
  if ($gemini -and ($gemini -cnotmatch '^[A-Za-z0-9._-]{20,}$' -or $gemini -match '^sk[-_]')) {
    Show-Note 'Gemini key sahi nahi lag rahi. Google AI Studio se poori key copy karo.' 'Warning'
    $geminiBox.Clear(); continue
  }
  break
}

$lines = @()
if ($openai) { $lines += "OPENAI_API_KEY=$openai" }
if ($gemini) { $lines += "GEMINI_API_KEY=$gemini" }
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
Write-Host "Saved: $(($lines | ForEach-Object { $_.Split('=')[0] }) -join ', ')"
Show-Note 'AI keys save ho gayi.' 'Information'
