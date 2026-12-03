param(
  [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
$credentialPath = Join-Path $env:LOCALAPPDATA 'PitterPan\winthor-oracle-credential.xml'
$envPath = Join-Path $ProjectRoot '.env.local'
if (-not (Test-Path -LiteralPath $credentialPath)) { throw 'Credencial Oracle local não encontrada.' }
if (-not (Test-Path -LiteralPath $envPath)) { throw '.env.local não encontrado.' }

$credential = Import-Clixml -LiteralPath $credentialPath
$tokenLine = Get-Content -LiteralPath $envPath | Where-Object {
  $_ -match '^\s*WINTHOR_STOCK_API_TOKEN\s*='
} | Select-Object -First 1
if (-not $tokenLine) { throw 'WINTHOR_STOCK_API_TOKEN não configurado.' }
$token = ($tokenLine -split '=', 2)[1].Trim().Trim('"').Trim("'")
if (-not $token) { throw 'WINTHOR_STOCK_API_TOKEN está vazio.' }

$env:ORACLE_PASSWORD = $credential.GetNetworkCredential().Password
$env:WINTHOR_STOCK_API_TOKEN = $token
try {
  Push-Location -LiteralPath $ProjectRoot
  try {
    & 'C:\Program Files\nodejs\node.exe' 'scripts\winthor-stock-api.mjs'
    if ($LASTEXITCODE -ne 0) { throw "API de estoque encerrou com código $LASTEXITCODE." }
  } finally { Pop-Location }
} finally {
  Remove-Item Env:ORACLE_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:WINTHOR_STOCK_API_TOKEN -ErrorAction SilentlyContinue
}
