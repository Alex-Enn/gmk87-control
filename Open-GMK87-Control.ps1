$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = 'http://127.0.0.1:8787'
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('Сначала установите Node.js LTS с сайта https://nodejs.org', 'GMK87 Control') | Out-Null
    Start-Process 'https://nodejs.org'
    exit 1
}
if (-not (Test-Path -LiteralPath (Join-Path $root 'node_modules'))) {
    $install = Start-Process -FilePath (Get-Command npm.cmd).Source -ArgumentList 'install --omit=dev' -WorkingDirectory $root -Wait -PassThru
    if ($install.ExitCode -ne 0) { throw 'Не удалось установить зависимости. Запустите npm install вручную.' }
}
try { $ready = (Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 1).StatusCode -eq 200 } catch { $ready = $false }
if (-not $ready) {
    Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'server.mjs' -WorkingDirectory $root -WindowStyle Hidden
    $deadline = (Get-Date).AddSeconds(10)
    do { Start-Sleep -Milliseconds 250; try { $ready = (Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 1).StatusCode -eq 200 } catch { $ready = $false } } while (-not $ready -and (Get-Date) -lt $deadline)
}
if (-not $ready) { throw 'Не удалось запустить GMK87 Control' }
Start-Process $url
