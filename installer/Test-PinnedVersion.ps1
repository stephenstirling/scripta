# Dot-sourced by the release build: fails the build unless a bundled program reports the version pinned for it in
# installer/bundled-programs.json, so the package can't carry a different version than About lists.
$script:PinnedPrograms = (Get-Content (Join-Path $PSScriptRoot "bundled-programs.json") -Raw | ConvertFrom-Json).programs

function Test-PinnedVersion([string] $Id, [string] $Reported) {
    $version = $script:PinnedPrograms.$Id.version
    if (-not $version) { throw "$Id is not pinned in bundled-programs.json" }
    # Whole version only: 10.08.1 must not pass for 10.08.10.
    if ($Reported -notmatch "(^|[^\d.])$([regex]::Escape($version))($|[^\d])") {
        throw "$Id reports '$Reported', not the pinned version $version"
    }
    Write-Host "$Id ${version}: $Reported"
}
