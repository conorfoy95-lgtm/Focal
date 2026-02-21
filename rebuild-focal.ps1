param(
  [string]$TargetDir = (Join-Path $HOME 'Desktop\Focal'),
  [string]$SourceDir
)

$ErrorActionPreference = 'Stop'

$RequiredFiles = @(
  'manifest.json',
  'background.js',
  'prelude.js',
  'content.js',
  'dictionary.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'README.md',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png'
)

$ScriptRootCandidate = $PSScriptRoot
$ScriptPathCandidate = $null
if ($MyInvocation -and $MyInvocation.PSCommandPath) {
  $ScriptPathCandidate = Split-Path -Parent $MyInvocation.PSCommandPath
}

function Test-ContainsRequiredFiles {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Directory
  )

  if (-not (Test-Path -LiteralPath $Directory -PathType Container)) {
    return $false
  }

  foreach ($RelativePath in $RequiredFiles) {
    $Candidate = Join-Path $Directory $RelativePath
    if (-not (Test-Path -LiteralPath $Candidate)) {
      return $false
    }
  }

  return $true
}

function Find-RepoRootFromPath {
  param(
    [Parameter(Mandatory = $true)]
    [string]$StartPath
  )

  if (-not (Test-Path -LiteralPath $StartPath)) {
    return $null
  }

  $Current = $StartPath
  if (-not (Test-Path -LiteralPath $Current -PathType Container)) {
    $Current = Split-Path -Parent $Current
  }

  while ($Current) {
    if (Test-ContainsRequiredFiles -Directory $Current) {
      return $Current
    }

    $Parent = Split-Path -Parent $Current
    if (-not $Parent -or $Parent -eq $Current) {
      break
    }

    $Current = $Parent
  }

  return $null
}

function Resolve-SourceDir {
  param(
    [string]$PreferredSourceDir
  )

  $Candidates = @(
    $PreferredSourceDir,
    $ScriptRootCandidate,
    $ScriptPathCandidate,
    ($PWD.Path),
    (Join-Path $HOME 'Desktop\Focal'),
    (Join-Path $HOME 'Focal')
  ) | Where-Object { $_ } | Select-Object -Unique

  foreach ($Candidate in $Candidates) {
    $Resolved = Find-RepoRootFromPath -StartPath $Candidate
    if ($Resolved) {
      return $Resolved
    }
  }

  throw (
    "Unable to locate extension source files automatically. Re-run with -SourceDir <path-to-Focal-repo> " +
    "where manifest.json, content.js, dictionary.js, popup files, prelude.js, and icons exist."
  )
}

$SourceDir = Resolve-SourceDir -PreferredSourceDir $SourceDir

$Missing = @()
foreach ($RelativePath in $RequiredFiles) {
  $FullPath = Join-Path $SourceDir $RelativePath
  if (-not (Test-Path -LiteralPath $FullPath)) {
    $Missing += $RelativePath
  }
}

if ($Missing.Count -gt 0) {
  throw ("Missing source file(s): " + ($Missing -join ', '))
}

if (Test-Path -LiteralPath $TargetDir) {
  Remove-Item -LiteralPath $TargetDir -Recurse -Force
}

New-Item -ItemType Directory -Path $TargetDir | Out-Null
New-Item -ItemType Directory -Path (Join-Path $TargetDir 'icons') | Out-Null

foreach ($RelativePath in $RequiredFiles) {
  $From = Join-Path $SourceDir $RelativePath
  $To = Join-Path $TargetDir $RelativePath
  $ToParent = Split-Path -Parent $To

  if (-not (Test-Path -LiteralPath $ToParent)) {
    New-Item -ItemType Directory -Path $ToParent -Force | Out-Null
  }

  Copy-Item -LiteralPath $From -Destination $To -Force
}

Write-Host "Done ✅"
Write-Host "Source: $SourceDir"
Write-Host "Extension copied to: $TargetDir"
Write-Host 'Open chrome://extensions -> Developer mode ON -> Load unpacked -> select this folder.'
