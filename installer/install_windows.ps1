# All Vid Save installer for Windows 10 and 11. Double click "Install on Windows.bat" in the unzipped folder (it runs this file).
# Everything goes into YOUR user folder. No administrator rights, no winget, no Python install needed:
#   %LOCALAPPDATA%\AllVidSave\bin        yt-dlp, ffmpeg, ffprobe, deno (downloaded from their official sites, checked against published checksums)
#   %LOCALAPPDATA%\AllVidSave\python     a private copy of Python for the helper (from python.org)
#   %LOCALAPPDATA%\AllVidSave\helper     the helper program Chrome talks to
#   %LOCALAPPDATA%\AllVidSave\extension  a copy of the extension to load in Chrome
#   one Chrome registry entry (HKCU\Software\Google\Chrome\NativeMessagingHosts\com.allvidsave.helper) that tells Chrome where the helper is
# Undo: powershell -ExecutionPolicy Bypass -File install_windows.ps1 -Remove
param([switch]$Remove, [switch]$SkipTools)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Where each tool comes from. Change a link or a pinned checksum here, nowhere else.
$HostName   = "com.allvidsave.helper"
$RegKey     = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
$PythonVer  = "3.12.8"
$PythonSha  = @{ AMD64 = "8d3f33be9eb810f23c102f08475af2854e50484b8e4e06275e937be61ce3d2fb"; ARM64 = "d34db37675973785a2a539cd1c8dde1b6d45665f48c615ef55274b3798bf9fd3" }
$PythonArch = @{ AMD64 = "amd64"; ARM64 = "arm64" }
$YtdlpBase  = "https://github.com/yt-dlp/yt-dlp/releases/latest/download"
$YtdlpFile  = @{ AMD64 = "yt-dlp.exe"; ARM64 = "yt-dlp_arm64.exe" }
$FfmpegBase = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest"
$FfmpegFile = @{ AMD64 = "ffmpeg-master-latest-win64-gpl.zip"; ARM64 = "ffmpeg-master-latest-winarm64-gpl.zip" }
$DenoBase   = "https://github.com/denoland/deno/releases/latest/download"
$DenoFile   = @{ AMD64 = "deno-x86_64-pc-windows-msvc.zip"; ARM64 = "deno-aarch64-pc-windows-msvc.zip" }

function Say($text) { Write-Host $text }
function Stop-Here($text) { Write-Host ""; Write-Host "Stopped: $text" -ForegroundColor Red; exit 1 }

$Base = Join-Path $env:LOCALAPPDATA "AllVidSave"
$Bin = Join-Path $Base "bin"

if ($Remove) {
  if (Test-Path $RegKey) { Remove-Item -Path $RegKey -Force }
  if (Test-Path $Base) {
    try { Remove-Item -Path $Base -Recurse -Force } catch { Stop-Here "some files are in use. Close Chrome completely, then run this again." }
  }
  Say "Removed All Vid Save (helper, tools and the Chrome link). Videos in Downloads\AllVidSave are untouched."
  exit 0
}

$Arch = $env:PROCESSOR_ARCHITEW6432
if (-not $Arch) { $Arch = $env:PROCESSOR_ARCHITECTURE }
if (-not $PythonSha.ContainsKey($Arch)) { Stop-Here "this PC has a processor type ($Arch) that this installer does not know." }

$Root = Split-Path -Parent $PSScriptRoot   # the unzipped folder: install\ sits inside it
$HelperSrc = Join-Path $Root "helper"
if (-not (Test-Path (Join-Path $HelperSrc "avs_helper"))) { Stop-Here "run this from the unzipped All Vid Save folder (the helper folder is missing next to it)." }

function Get-File($url, $dest) {
  try { Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing } catch { Stop-Here "could not download $url . Check your internet and run the installer again." }
}
function Test-Sha($file, $want, $label) {
  $got = (Get-FileHash -Path $file -Algorithm SHA256).Hash.ToLower()
  if ($got -ne $want.ToLower()) { Stop-Here "$label did not match its published checksum, so it was not installed." }
}
function Find-Sum($text, $name) {
  foreach ($line in ($text -split "`n")) {
    $parts = $line.Trim() -split "\s+"
    if ($parts.Count -ge 2 -and $parts[1].TrimStart("*") -eq $name) { return $parts[0] }
  }
  return $null
}

$Tmp = Join-Path ([IO.Path]::GetTempPath()) ("avs-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $Tmp | Out-Null
try {
  # Stop an old helper that Chrome may still hold open, so its files can be replaced.
  Get-Process -Name python -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$Base\*" } | Stop-Process -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $Bin | Out-Null

  if ($SkipTools) {
    if (-not (Test-Path (Join-Path $Bin "yt-dlp.exe"))) { Stop-Here "nothing is installed yet, so there is nothing to update. Run Install on Windows.bat and type 1." }
    Say "Updating the extension and the helper (the tools are not downloaded again)."
  } else {
    Say "1/5 Downloading yt-dlp (the part that finds the video)..."
    $name = $YtdlpFile[$Arch]
    Get-File "$YtdlpBase/$name" (Join-Path $Tmp $name)
    Get-File "$YtdlpBase/SHA2-256SUMS" (Join-Path $Tmp "ytdlp.sums")
    $want = Find-Sum (Get-Content (Join-Path $Tmp "ytdlp.sums") -Raw) $name
    if (-not $want) { Stop-Here "could not read the yt-dlp checksum list." }
    Test-Sha (Join-Path $Tmp $name) $want "yt-dlp"
    Copy-Item (Join-Path $Tmp $name) (Join-Path $Bin "yt-dlp.exe") -Force

    Say "2/5 Downloading ffmpeg (the part that joins and converts, about 150 MB)..."
    $name = $FfmpegFile[$Arch]
    Get-File "$FfmpegBase/$name" (Join-Path $Tmp $name)
    Get-File "$FfmpegBase/checksums.sha256" (Join-Path $Tmp "ffmpeg.sums")
    $want = Find-Sum (Get-Content (Join-Path $Tmp "ffmpeg.sums") -Raw) $name
    if (-not $want) { Stop-Here "could not read the ffmpeg checksum list." }
    Test-Sha (Join-Path $Tmp $name) $want "ffmpeg"
    Expand-Archive -Path (Join-Path $Tmp $name) -DestinationPath (Join-Path $Tmp "ffmpeg") -Force
    foreach ($exe in "ffmpeg.exe", "ffprobe.exe") {
      $found = Get-ChildItem -Path (Join-Path $Tmp "ffmpeg") -Recurse -Filter $exe | Select-Object -First 1
      if (-not $found) { Stop-Here "$exe was not in the ffmpeg download." }
      Copy-Item $found.FullName (Join-Path $Bin $exe) -Force
    }

    Say "3/5 Downloading deno (lets yt-dlp read YouTube's page code)..."
    $name = $DenoFile[$Arch]
    Get-File "$DenoBase/$name" (Join-Path $Tmp $name)
    Get-File "$DenoBase/$name.sha256sum" (Join-Path $Tmp "deno.sum")
    $match = [regex]::Match((Get-Content (Join-Path $Tmp "deno.sum") -Raw), "[0-9a-fA-F]{64}")
    if (-not $match.Success) { Stop-Here "could not read the deno checksum." }
    Test-Sha (Join-Path $Tmp $name) $match.Value "deno"
    Expand-Archive -Path (Join-Path $Tmp $name) -DestinationPath (Join-Path $Tmp "deno") -Force
    Copy-Item (Join-Path $Tmp "deno\deno.exe") (Join-Path $Bin "deno.exe") -Force
  }

  Say "4/5 Setting up Python for the helper..."
  $PyDir = Join-Path $Base "python"
  if (-not (Test-Path (Join-Path $PyDir "python.exe"))) {
    $name = "python-$PythonVer-embed-$($PythonArch[$Arch]).zip"
    Get-File "https://www.python.org/ftp/python/$PythonVer/$name" (Join-Path $Tmp $name)
    Test-Sha (Join-Path $Tmp $name) $PythonSha[$Arch] "Python"
    Expand-Archive -Path (Join-Path $Tmp $name) -DestinationPath $PyDir -Force
    # This private Python only looks where its ._pth file says, so tell it where the helper lives.
    $pth = Get-ChildItem -Path $PyDir -Filter "python*._pth" | Select-Object -First 1
    Add-Content -Path $pth.FullName -Value "..\helper"
  }

  Say "5/5 Setting up the helper and the extension copy..."
  $HelperDst = Join-Path $Base "helper"
  if (Test-Path $HelperDst) {
    try { Remove-Item -Path $HelperDst -Recurse -Force } catch { Stop-Here "the helper is in use. Close Chrome completely, then run this again." }
  }
  New-Item -ItemType Directory -Force -Path $HelperDst | Out-Null
  Copy-Item -Path (Join-Path $HelperSrc "avs_helper") -Destination $HelperDst -Recurse -Force
  Get-ChildItem -Path $HelperDst -Recurse -Directory -Filter "__pycache__" | Remove-Item -Recurse -Force
  Copy-Item -Path (Join-Path $HelperSrc "run_helper.bat") -Destination $HelperDst -Force

  $ExtDst = Join-Path $Base "extension"
  $ExtSrc = Join-Path $Root "extension"
  if (Test-Path $ExtSrc) {
    # Keep the folder itself (Chrome may have it loaded) and replace what is inside it.
    New-Item -ItemType Directory -Force -Path $ExtDst | Out-Null
    try { Get-ChildItem -Path $ExtDst -Force | Remove-Item -Recurse -Force } catch { Stop-Here "the extension folder is in use. Close Chrome completely, then run this again." }
    Copy-Item -Path (Join-Path $ExtSrc "*") -Destination $ExtDst -Recurse -Force
  }

  # extension_id.txt: one Chrome extension ID per line.
  $origins = @()
  foreach ($line in (Get-Content (Join-Path $HelperSrc "extension_id.txt"))) {
    $id = $line.Trim()
    if (-not $id) { continue }
    if ($id -notmatch "^[a-p]{32}$") { Stop-Here "extension_id.txt has a line that is not a valid Chrome extension ID: $id" }
    $origins += "chrome-extension://$id/"
  }
  if ($origins.Count -eq 0) { Stop-Here "extension_id.txt is empty." }
  $manifest = [ordered]@{
    name = $HostName
    description = "All Vid Save helper (runs yt-dlp and ffmpeg on this PC)"
    path = (Join-Path $HelperDst "run_helper.bat")
    type = "stdio"
    allowed_origins = $origins
  }
  $manifestPath = Join-Path $Base "$HostName.json"
  [IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
  New-Item -Path $RegKey -Force | Out-Null
  Set-ItemProperty -Path $RegKey -Name "(default)" -Value $manifestPath
} finally {
  Remove-Item -Path $Tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$Version = ""
try { $Version = (Get-Content (Join-Path $ExtDst "manifest.json") -Raw | ConvertFrom-Json).version } catch { }
Say ""
Say "============================================================"
Say " All Vid Save $Version is ready."
Say "============================================================"
Say ""
Say " The extension is in this folder:"
Say "   $ExtDst"
Say ""
Say " FIRST TIME: add it to Chrome"
Say "   1. Open chrome://extensions and switch on Developer mode (top right)."
Say "   2. Click Load unpacked and pick the folder above."
Say "   3. Pin All Vid Save from the puzzle icon."
Say ""
Say " ALREADY ADDED BEFORE: update it"
Say "   1. Open chrome://extensions."
Say "   2. Press the round reload arrow on the All Vid Save card."
Say "   (If the card points at a different folder, remove it and use Load unpacked with the folder above.)"
Say ""
Say " To remove everything later: run Install on Windows.bat again and type 2."
if (Test-Path $ExtDst) { Start-Process explorer.exe $ExtDst }
