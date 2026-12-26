# Lets a registered user hear Jarvis (this uses your ElevenLabs credits), or takes it back.
# Run: powershell -ExecutionPolicy Bypass -File scripts\approve-voice.ps1 -Email person@example.com
# Add -Remove to take the approval back.
param([Parameter(Mandatory)][string]$Email, [switch]$Remove)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Strict on purpose: the address goes into an SQL statement.
if ($Email -notmatch '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$') { Write-Host 'That is not a valid email address.'; exit 1 }
$value = if ($Remove) { 'false' } else { 'true' }
$sql = "update public.profiles set voice_approved = $value where user_id = " +
  "(select id from auth.users where lower(email) = lower('$Email') and email_confirmed_at is not null) returning voice_approved"
$out = (& npx.cmd supabase db query --remote --yes $sql) -join "`n"
if ($LASTEXITCODE -ne 0 -or $out -notmatch "`"voice_approved`":\s*$value") {
  Write-Host 'FAILED: no user with this confirmed email address.'; exit 1
}
Write-Host "Voice approved: $value"
