param(
  [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.ico'  = 'image/x-icon'
}

function Get-LocalLanIps {
  try {
    return Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
      Where-Object {
        $_.IPAddress -ne '127.0.0.1' -and
        $_.IPAddress -notlike '169.254.*' -and
        $_.PrefixOrigin -ne 'WellKnown'
      } |
      Select-Object -ExpandProperty IPAddress -Unique
  } catch {
    return @()
  }
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
$listener.Start()

Write-Host ''
Write-Host "RutaGo corriendo en esta PC: http://localhost:$Port" -ForegroundColor Green
$lanIps = Get-LocalLanIps
if ($lanIps.Count -gt 0) {
  foreach ($ip in $lanIps) {
    Write-Host "Para probar desde tu telefono (mismo Wi-Fi): http://${ip}:$Port" -ForegroundColor Cyan
  }
} else {
  Write-Host "Ejecuta 'ipconfig' en otra consola para ver tu IPv4 local y abrir http://<TU_IP>:$Port en el telefono." -ForegroundColor Yellow
}
Write-Host 'Presiona Ctrl+C o cierra esta ventana para detener el servidor.' -ForegroundColor Gray
Write-Host ''

Start-Process "http://localhost:$Port"

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) {
        continue
      }

      while ($true) {
        $headerLine = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($headerLine)) { break }
      }

      $parts = $requestLine.Split(' ')
      $method = if ($parts.Length -ge 1) { $parts[0] } else { 'GET' }
      $rawUrl = if ($parts.Length -ge 2) { $parts[1] } else { '/' }
      $pathOnly = ($rawUrl -split '\?')[0]
      $relPath = [System.Uri]::UnescapeDataString($pathOnly).TrimStart('/')
      if ([string]::IsNullOrWhiteSpace($relPath)) {
        $relPath = 'index.html'
      }

      $safeRelPath = $relPath -replace '/', '\'
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $safeRelPath))

      $statusLine = 'HTTP/1.1 200 OK'
      $contentType = 'text/plain; charset=utf-8'
      [byte[]]$body = @()

      if (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $statusLine = 'HTTP/1.1 403 Forbidden'
        $body = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
      } elseif (Test-Path $fullPath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
        $body = [System.IO.File]::ReadAllBytes($fullPath)
      } else {
        $statusLine = 'HTTP/1.1 404 Not Found'
        $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
      }

      $headersText = "$statusLine`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
      $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headersText)
      $stream.Write($headerBytes, 0, $headerBytes.Length)
      if ($method -ne 'HEAD' -and $body.Length -gt 0) {
        $stream.Write($body, 0, $body.Length)
      }
      $stream.Flush()
    } catch {
      # Ignore individual aborted client connections
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
