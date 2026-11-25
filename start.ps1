# 幻想云盘 — 本地快速启动
Set-Location $PSScriptRoot
$env:ADMIN_EMAIL = "sifangzhiji@qq.com"
$env:ADMIN_PASSWORD = "Pipi20100817"
$env:STORAGE_DIR = (Join-Path $PSScriptRoot "storage")
$env:DATA_DIR = (Join-Path $PSScriptRoot "data")

if (!(Test-Path server\node_modules)) {
  Set-Location server; npm install --no-audit --no-fund; Set-Location $PSScriptRoot
}
if (!(Test-Path client\node_modules)) {
  Set-Location client; npm install --no-audit --no-fund; Set-Location $PSScriptRoot
}

# 前端构建（供 Express 静态托管）
if (!(Test-Path client\dist\index.html)) {
  Set-Location client; npm run build; Set-Location $PSScriptRoot
}

$env:PORT = "8000"
Write-Host "启动 :8000 （管理员 ${env:ADMIN_EMAIL}）"
node server\src\index.js
