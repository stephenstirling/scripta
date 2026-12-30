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
# The same file at other addresses of its publisher, tried in turn when one is down; the SHA-256 must match whichever
# answers.
$urls = @($url) + @($entry.mirrors | Where-Object { $_ })
$failures = @()
foreach ($candidate in $urls) {
    if ((Test-Path $file) -and (Get-FileHash $file -Algorithm SHA256).Hash -eq $expected.ToUpperInvariant()) { break }
    $retry = @{}
    if ($PSVersionTable.PSVersion.Major -ge 7) { $retry = @{ MaximumRetryCount = 3; RetryIntervalSec = 15 } }
    try {
        Invoke-WebRequest $candidate -OutFile $file -UseBasicParsing @retry
    } catch {
        $failures += "${candidate}: $($_.Exception.Message)"
        continue
    }
    $actual = (Get-FileHash $file -Algorithm SHA256).Hash
    if ($actual -ne $expected.ToUpperInvariant()) {
        Remove-Item $file -Force
        throw "$candidate has SHA-256 $actual, not the pinned $expected"
    }
}
if (-not (Test-Path $file)) { throw "No address for $Id $Name answered:`n$($failures -join "`n")" }
Write-Host "$Id $($entry.version)$(if ($Name) { " $Name" }): SHA-256 matches" -ForegroundColor DarkGray
$file
