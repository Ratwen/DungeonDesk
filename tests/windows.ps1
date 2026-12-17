$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$env:DD_TEST='1'
$env:PORT='4288'
$env:Path="$env:SystemRoot\System32;$env:SystemRoot"
$proc=Start-Process -FilePath "$root\start.cmd" -WorkingDirectory $root -WindowStyle Hidden -PassThru
try {
  for($i=0;$i -lt 40;$i++){
    try { $result=Invoke-WebRequest -UseBasicParsing http://127.0.0.1:4288/ -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 250 }
  }
  if(!$result -or $result.Content -notmatch 'DungeonDesk'){throw 'Windows launch failed'}
  foreach($file in Get-ChildItem "$root\dist" -File -Recurse){
    $path=$file.FullName.Substring(("$root\dist").Length).Replace('\','/')
    $r=Invoke-WebRequest -UseBasicParsing ("http://127.0.0.1:4288"+$path)
    if($r.RawContentLength -ne $file.Length){throw $path}
  }
  Write-Output 'Windows start.cmd OK without Node.js'
} finally {
  Get-Process -Name DungeonDesk -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$root\DungeonDesk.exe" -and $_.StartTime -ge $proc.StartTime } | Stop-Process
}
