# Builds Blackmarketreader.com for Windows with the C# compiler every Windows has (no SDK needed).
#   .\build.ps1          the program players download -> ui\public\download\blackmarketreader.exe
#   .\build.ps1 -Test    the test build that plays a recording -> out\reader-test.exe
param([switch]$Test)
$ErrorActionPreference = "Stop"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$sources = "Photon.cs", "Notes.cs", "Island.cs", "Capture.cs", "PageServer.cs", "Window.cs", "Program.cs", "Replay.cs" | ForEach-Object { Join-Path $PSScriptRoot $_ }
$public = Join-Path $PSScriptRoot "..\Albion_ProfitChecker\ui\public"
$common = "/nologo", "/optimize+", "/warn:4", "/warnaserror+", "/codepage:65001", "/win32icon:$public\favicon.ico", "/resource:$public\picture\islands\ready.jpg,island.jpg", "/resource:$public\apple-touch-icon.png,logo.png", "/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll"
if ($Test) {
  $out = Join-Path $PSScriptRoot "out\reader-test.exe"
  $extra = "/target:exe", "/define:TEST"
} else {
  $out = Join-Path $PSScriptRoot "out\blackmarketreader.exe"
  $extra = "/target:winexe", "/win32manifest:$(Join-Path $PSScriptRoot 'app.manifest')"
}
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
& $csc @common @extra "/out:$out" @sources
if ($LASTEXITCODE) { exit $LASTEXITCODE }

# It may only listen. Every Windows function the finished program calls is looked up in the program itself:
# anything that could send to the network, touch another process or load native code stops the build.
$module = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($out)).ManifestModule
$calls = @(for ($token = 0x0A000001; $token -lt 0x0A010000; $token++) {
  try { $m = $module.ResolveMember($token) } catch [ArgumentOutOfRangeException] { break } catch { continue }
  "$($m.DeclaringType.FullName).$($m.Name)"
}) | Sort-Object -Unique
$network = "Socket..ctor", "Socket.Bind", "Socket.set_ReceiveBufferSize", "Socket.SetSocketOption", "Socket.IOControl", "Socket.Receive", "Socket.Close",
  "TcpListener..ctor", "TcpListener.set_ExclusiveAddressUse", "TcpListener.Start", "TcpListener.AcceptTcpClient", "TcpListener.Stop",
  "TcpClient.set_NoDelay", "TcpClient.set_ReceiveTimeout", "TcpClient.set_SendTimeout", "TcpClient.GetStream", "TcpClient.Close" | ForEach-Object { "System.Net.Sockets.$_" }
$processes = "Start", "WaitForExit" | ForEach-Object { "System.Diagnostics.Process.$_" }
$native = @($module.GetTypes() | ForEach-Object { $_.GetMethods("Static,Instance,Public,NonPublic,DeclaredOnly") } | Where-Object { $_.Attributes -band [Reflection.MethodAttributes]::PinvokeImpl })
$bad = @($calls | Where-Object {
  ($_ -like "System.Net.*" -and $_ -notlike "System.Net.NetworkInformation.*" -and $_ -notlike "System.Net.IP*" -and $network -notcontains $_) -or
  ($_ -like "System.Diagnostics.Process.*" -and $processes -notcontains $_) -or $_ -like "*InteropServices*" -or $_ -like "Microsoft.Win32*"
}) + $native
if ($calls.Count -lt 100 -or $bad.Count) { Remove-Item $out; throw "Not read only, or not checked ($($calls.Count) calls): $($bad -join ', ')" }
"Read only: $($calls.Count) functions checked, none sends to the network or touches another process."
# only a checked program gets to the players (and the dev server never sees a half-written one)
if (-not $Test) { $out = Copy-Item $out (New-Item -ItemType Directory -Force (Join-Path $public "download")) -Force -PassThru }
Get-FileHash $out -Algorithm SHA256 | Select-Object Hash, Path | Format-List
