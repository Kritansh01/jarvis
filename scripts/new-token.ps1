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

# For the user this PC already belongs to. The first time: the only user with voice approval.
$sql = "with pc as (select user_id as id from public.device_tokens where label = 'pc' order by created_at desc limit 1), " +
  "u as (select id from pc union all select user_id from public.profiles where voice_approved " +
  "and not exists (select 1 from pc) and (select count(*) from public.profiles where voice_approved) = 1), " +
  "old as (update public.device_tokens set revoked_at = now() where label = 'pc' and revoked_at is null and user_id in (select id from u)) " +
  "insert into public.device_tokens (user_id, label, token_hash) select id, 'pc', '$hash' from u returning label"
$out = (& npx.cmd supabase db query --remote --yes $sql) -join "`n"
if ($LASTEXITCODE -ne 0 -or $out -notmatch '"label":\s*"pc"') {
  Write-Host 'FAILED: no token was made. Exactly one user must have voice approval.'; exit 1
}

[void](New-Item -ItemType Directory -Force '.local')
ConvertTo-SecureString $token -AsPlainText -Force | ConvertFrom-SecureString | Set-Content '.local\jarvis-token.txt' -Encoding ascii
Write-Host 'New Jarvis token saved.'
