# Builds the Island Reader with the C# compiler every Windows has (no SDK needed).
#   .\build.ps1          the program players download -> ui\public\download\island-reader.exe
#   .\build.ps1 -Test    the test build that plays a recording -> out\island-reader-test.exe
param([switch]$Test)
$ErrorActionPreference = "Stop"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$sources = "Photon.cs", "Island.cs", "Capture.cs", "PageServer.cs", "Program.cs", "Replay.cs" | ForEach-Object { Join-Path $PSScriptRoot $_ }
$common = "/nologo", "/optimize+", "/warn:4", "/warnaserror+", "/codepage:65001", "/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll"
if ($Test) {
  $out = Join-Path $PSScriptRoot "out\island-reader-test.exe"
  $extra = "/target:exe", "/define:TEST"
} else {
  $out = Join-Path $PSScriptRoot "..\Albion_ProfitChecker\ui\public\download\island-reader.exe"
  $extra = "/target:winexe", "/win32manifest:$(Join-Path $PSScriptRoot 'app.manifest')"
}
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
& $csc @common @extra "/out:$out" @sources
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Get-FileHash $out -Algorithm SHA256 | Select-Object Hash, Path | Format-List
