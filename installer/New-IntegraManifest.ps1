<#
  Checks integra-app.json against the setup just built, then writes the copy that goes on the release, so Integra
  can check who signed the setup before it runs it. Throws if anything doesn't line up, so a wrong release is never
  published.

  Checks: the fields Integra needs, the repository, exactly one setup matching assetPattern with this version's
  name and version, and that the setup is signed by the certificate in Scripta-signing.cer. With -Release (a tag
  build) integra-app.json's signerThumbprint must also be that certificate's and the README must show it; other
  builds are signed with a throwaway certificate, whose thumbprint goes in their copy instead.
  The release copy is the file plus "version", "tag" and "asset" (the root file carries none, so it never goes stale).
#>
param(
    [Parameter(Mandatory)] [string] $Version,      # e.g. 3.5.1
    [Parameter(Mandatory)] [string] $Repo,         # e.g. stephenstirling/scripta
    [Parameter(Mandatory)] [string] $ReleaseDir,   # holds the setup and Scripta-signing.cer
    [switch] $Release,
    [string] $Manifest = (Join-Path (Split-Path -Parent $PSScriptRoot) 'integra-app.json'),
    [string] $Readme = (Join-Path (Split-Path -Parent $PSScriptRoot) 'README.md')
)
$ErrorActionPreference = 'Stop'
function Fail($msg) { throw "integra-app.json: $msg" }

$m = Get-Content $Manifest -Raw | ConvertFrom-Json
foreach ($field in 'schema','id','name','publisher','repo','assetPattern','checksumAsset','exe','minWindows','arch','installDir','dataDir','stopCommand') {
    if ($null -eq $m.$field -or "$($m.$field)" -eq '') { Fail "missing '$field'." }
}
if ($m.schema -ne 1) { Fail "schema is $($m.schema), this script knows 1." }
foreach ($field in 'version','tag','asset') {
    if ($m.PSObject.Properties.Name -contains $field) { Fail "remove '$field' from the file in the repository; the build adds it." }
}
if ($m.repo -ne $Repo) { Fail "repo is '$($m.repo)' but this build is from '$Repo'." }
if ($m.arch -ne 'x64') { Fail "arch is '$($m.arch)', but the build is x64." }
$min = [version]'0.0'
if (-not [version]::TryParse($m.minWindows, [ref]$min)) { Fail "minWindows '$($m.minWindows)' is not a version number." }
if ($m.stopCommand -notmatch "^$([regex]::Escape($m.exe))( --[a-z-]+)*$") { Fail "stopCommand must be '$($m.exe)' plus --switches." }

$setups = @(Get-ChildItem $ReleaseDir -File | Where-Object { $_.Name -like $m.assetPattern })
if ($setups.Count -ne 1) { Fail "assetPattern '$($m.assetPattern)' matches $($setups.Count) files, expected exactly 1." }
$setup = $setups[0]
if ($setup.Name -ne "Scripta-$Version-setup-x64.exe") { Fail "the setup is '$($setup.Name)', expected 'Scripta-$Version-setup-x64.exe'." }
$fileVersion = [version]$setup.VersionInfo.FileVersion
if ("$($fileVersion.Major).$($fileVersion.Minor).$($fileVersion.Build)" -ne $Version) { Fail "the setup says version $fileVersion, not $Version." }

$cer = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList (Join-Path $ReleaseDir 'Scripta-signing.cer')
$sig = Get-AuthenticodeSignature $setup.FullName
if (-not $sig.SignerCertificate -or $sig.SignerCertificate.Thumbprint -ne $cer.Thumbprint) { Fail "$($setup.Name) is not signed by the certificate in Scripta-signing.cer ($($cer.Thumbprint))." }
if ($sig.Status -notin 'Valid', 'UnknownError') { Fail "$($setup.Name) has a bad signature ($($sig.Status))." }

if ($Release) {
    if ($m.signerThumbprint -ne $cer.Thumbprint) {
        Fail "signerThumbprint is '$($m.signerThumbprint)' but the release is signed with $($cer.Thumbprint). Put that thumbprint in integra-app.json and the README, merge, and tag again."
    }
    if (-not (Select-String -Path $Readme -SimpleMatch $cer.Thumbprint -Quiet)) {
        Fail "README.md doesn't show the signing certificate's thumbprint $($cer.Thumbprint)."
    }
} else {
    $m.signerThumbprint = $cer.Thumbprint
}

$m | Add-Member -NotePropertyName version -NotePropertyValue $Version
$m | Add-Member -NotePropertyName tag -NotePropertyValue "v$Version"
$m | Add-Member -NotePropertyName asset -NotePropertyValue $setup.Name
$out = Join-Path $ReleaseDir 'integra-app.json'
[IO.File]::WriteAllText($out, (($m | ConvertTo-Json -Depth 5) -replace "`r`n", "`n") + "`n", (New-Object Text.UTF8Encoding $false))
Write-Host "integra-app.json OK for $($setup.Name) (signer $($cer.Thumbprint))"
