# Makes a new Jarvis token, sets it in Supabase and keeps an encrypted copy in .local\jarvis-token.txt.
# Only this Windows account on this computer can decrypt that copy (DPAPI). Nothing is printed.
# The old token stops working. Run: powershell -ExecutionPolicy Bypass -File scripts\new-token.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$token = [BitConverter]::ToString($bytes).Replace('-', '')

# The CLI reads a file, so the value never appears on a command line. The file is always deleted.
$file = [IO.Path]::GetTempFileName()
try {
  [IO.File]::WriteAllText($file, "JARVIS_SPEAK_TOKEN=$token")
  & npx.cmd supabase secrets set --env-file $file --yes | Out-Null
  $code = $LASTEXITCODE
} finally {
  Remove-Item $file -Force
}
if ($code -ne 0) { Write-Host 'FAILED: Supabase did not save the token.'; exit 1 }

[void](New-Item -ItemType Directory -Force '.local')
ConvertTo-SecureString $token -AsPlainText -Force | ConvertFrom-SecureString | Set-Content '.local\jarvis-token.txt' -Encoding ascii
Write-Host 'New Jarvis token saved.'
