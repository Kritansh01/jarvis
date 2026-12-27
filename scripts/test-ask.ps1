# Asks the live "ask" function one question with the token saved by new-token.ps1.
# Uses a little OpenAI credit and one of the day's questions.
# Run: powershell -ExecutionPolicy Bypass -File scripts\test-ask.ps1
param([string]$Question = 'In one short sentence, what is 7 times 6?')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$ref = (Get-Content (Join-Path $PSScriptRoot '..\supabase\.temp\project-ref') -Raw).Trim()
$saved = Join-Path $PSScriptRoot '..\.local\jarvis-token.txt'
if (-not (Test-Path $saved)) { Write-Host 'No saved token. Run scripts\new-token.ps1 first.'; exit 1 }
$secure = (Get-Content $saved -Raw).Trim() | ConvertTo-SecureString
$token = (New-Object Management.Automation.PSCredential('jarvis', $secure)).GetNetworkCredential().Password

try {
  $res = Invoke-WebRequest -UseBasicParsing -Method Post -TimeoutSec 90 `
    -Uri "https://$ref.supabase.co/functions/v1/ask" `
    -Headers @{ Authorization = "Bearer $token" } `
    -ContentType 'application/json; charset=utf-8' `
    -Body ([Text.Encoding]::UTF8.GetBytes((@{ question = $Question } | ConvertTo-Json)))
} catch {
  $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'no response' }
  Write-Host "FAILED: $status (501: no key saved, 502: the AI service refused, for example no credit)"; exit 1
}
$json = [Text.Encoding]::UTF8.GetString($res.RawContentStream.ToArray()) | ConvertFrom-Json
Write-Host "OK: HTTP $($res.StatusCode)"
Write-Host "Answer: $($json.answer)"
