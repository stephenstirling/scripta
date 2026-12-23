# Downloads one file pinned in installer/bundled-programs.json and refuses it unless its SHA-256 matches. Prints the
# path of the checked file. The release build uses this for every program it bundles, so a release can't pick up a new
# version, or a changed file, by itself.
param(
    [Parameter(Mandatory)] [string] $Id,
    # For an entry with several files (tessdata): which one.
    [string] $Name,
    [string] $Group = "programs"
)
$ErrorActionPreference = "Stop"
$pins = Get-Content (Join-Path $PSScriptRoot "bundled-programs.json") -Raw | ConvertFrom-Json
$entry = $pins.$Group.$Id
if (-not $entry) { throw "$Id is not pinned in bundled-programs.json" }
$url = $entry.url
$expected = $entry.sha256
if ($Name) {
    $url = $url.Replace("{name}", $Name)
    $expected = $entry.files.$Name
}
if (-not $expected) { throw "No SHA-256 pinned for $Id $Name" }

$dir = Join-Path $(if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }) "pinned"
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ([IO.Path]::GetFileName(([Uri]$url).AbsolutePath))
if (-not (Test-Path $file) -or (Get-FileHash $file -Algorithm SHA256).Hash -ne $expected.ToUpperInvariant()) {
    $retry = @{}
    if ($PSVersionTable.PSVersion.Major -ge 7) { $retry = @{ MaximumRetryCount = 5; RetryIntervalSec = 15 } }
    Invoke-WebRequest $url -OutFile $file -UseBasicParsing @retry
}
$actual = (Get-FileHash $file -Algorithm SHA256).Hash
if ($actual -ne $expected.ToUpperInvariant()) {
    Remove-Item $file -Force
    throw "$url has SHA-256 $actual, not the pinned $expected"
}
Write-Host "$Id $($entry.version)$(if ($Name) { " $Name" }): SHA-256 matches" -ForegroundColor DarkGray
$file
