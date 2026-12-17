$ErrorActionPreference = 'Stop'
$version = (Get-Content "$PSScriptRoot/package.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$dir = New-Item -ItemType Directory -Force "$PSScriptRoot/packages"
Push-Location $PSScriptRoot
try {
    Compress-Archive -Path dist/* -DestinationPath "$dir/DungeonDesk-Web-$version.zip" -Force
    Compress-Archive -Path dist,DungeonDesk.exe,start.cmd,Launcher.cs,docs/WINDOWS.md,docs/CHARACTERS.md,docs/COMBAT.md,docs/SESSION.md,docs/SOUNDPAD.md,docs/BACKUP.md,THIRD_PARTY.txt -DestinationPath "$dir/DungeonDesk-Windows-$version.zip" -Force
} finally {
    Pop-Location
}
