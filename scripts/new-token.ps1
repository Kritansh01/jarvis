# Makes a Jarvis device token for this PC and keeps an encrypted copy in .local\jarvis-token.txt.
# Only this Windows account on this computer can decrypt that copy (DPAPI). Nothing is printed.
# Supabase stores only a hash, tied to your user. The PC's previous token is revoked.
# Run: powershell -ExecutionPolicy Bypass -File scripts\new-token.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$token = 'jv_' + [BitConverter]::ToString($bytes).Replace('-', '').ToLower()
$sha = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($token))
$hash = [BitConverter]::ToString($sha).Replace('-', '').ToLower()

# Works only while the project has exactly one user, so a token can never go to the wrong person.
$sql = "with u as (select id from auth.users where (select count(*) from auth.users) = 1), " +
  "old as (update public.device_tokens set revoked_at = now() where label = 'pc' and revoked_at is null and user_id in (select id from u)) " +
  "insert into public.device_tokens (user_id, label, token_hash) select id, 'pc', '$hash' from u returning label"
$out = (& npx.cmd supabase db query --remote --yes $sql) -join "`n"
if ($LASTEXITCODE -ne 0 -or $out -notmatch '"label":\s*"pc"') {
  Write-Host 'FAILED: no token was made. The project must have exactly one user.'; exit 1
}

[void](New-Item -ItemType Directory -Force '.local')
ConvertTo-SecureString $token -AsPlainText -Force | ConvertFrom-SecureString | Set-Content '.local\jarvis-token.txt' -Encoding ascii
Write-Host 'New Jarvis token saved.'
