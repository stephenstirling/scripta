<#
  Builds and signs Scripta.Identity.msix, the sparse package that gives the installed Scripta an identity so
  Windows 11 shows ScriptaShell.dll's commands in its own right-click menu. The package carries only
  Identity/AppxManifest.xml; ScriptaShell.dll, Scripta.exe and Assets\Scripta.png must already be in
  -ExternalRoot (the folder the installer copies), where Windows resolves them after registration.

  Signing: -PfxPath and the SCRIPTA_PFX_PASSWORD environment variable (the certificate from New-SigningCert.ps1).
#>
param(
    [Parameter(Mandatory)] [string] $Version,
    [Parameter(Mandatory)] [string] $ExternalRoot,
    [Parameter(Mandatory)] [string] $OutPath,
    [Parameter(Mandatory)] [string] $PfxPath,
    [string] $TimestampUrl = 'http://timestamp.digicert.com'
)

$ErrorActionPreference = 'Stop'
if (-not $env:SCRIPTA_PFX_PASSWORD) { throw 'Set SCRIPTA_PFX_PASSWORD to the signing certificate password.' }
if (-not (Test-Path $PfxPath)) { throw "Signing certificate not found: $PfxPath" }
foreach ($required in 'Scripta.exe', 'ScriptaShell.dll', 'Assets/Scripta.png') {
    if (-not (Test-Path (Join-Path $ExternalRoot $required))) { throw "$required is missing from $ExternalRoot." }
}

# MSIX versions are four numbers.
if ($Version -notmatch '^(\d+)\.(\d+)\.(\d+)') { throw "Version '$Version' cannot be an MSIX version." }
$packageVersion = "$($Matches[1]).$($Matches[2]).$($Matches[3]).0"

$payload = Join-Path $env:TEMP ('Scripta.Identity.' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $payload | Out-Null
try {
    [xml]$manifest = Get-Content (Join-Path $PSScriptRoot 'Identity/AppxManifest.xml') -Raw
    $identity = $manifest.SelectSingleNode("/*[local-name()='Package']/*[local-name()='Identity']")
    $identity.SetAttribute('Version', $packageVersion)
    $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($PfxPath, $env:SCRIPTA_PFX_PASSWORD)
    try {
        # Windows refuses a package whose Publisher differs from its signer's subject.
        if ($identity.GetAttribute('Publisher') -ne $certificate.Subject) {
            throw "Publisher '$($identity.GetAttribute('Publisher'))' does not match the certificate subject '$($certificate.Subject)'."
        }
    } finally {
        $certificate.Dispose()
    }
    $manifest.Save((Join-Path $payload 'AppxManifest.xml'))

    $kit = Join-Path "${env:ProgramFiles(x86)}" 'Windows Kits/10/bin'
    function Find-KitTool([string] $name) {
        $tool = Get-ChildItem $kit -Filter $name -Recurse -ErrorAction SilentlyContinue |
            Where-Object FullName -Match "[\\/]x64[\\/]$([regex]::Escape($name))$" |
            Sort-Object { [version]($_.FullName -replace '.*\\bin\\(\d+\.\d+\.\d+\.\d+)\\.*', '$1') } -Descending |
            Select-Object -First 1
        if (-not $tool) { throw "$name not found. Install the Windows 10/11 SDK." }
        $tool.FullName
    }
    $makeappx = Find-KitTool 'makeappx.exe'
    $signtool = Find-KitTool 'signtool.exe'

    New-Item -ItemType Directory -Force (Split-Path -Parent $OutPath) | Out-Null
    if (Test-Path $OutPath) { Remove-Item $OutPath -Force }
    # /nv: the manifest names files that live in the install folder, not in this package.
    & $makeappx pack /d $payload /p $OutPath /o /nv
    if ($LASTEXITCODE -ne 0) { throw "MakeAppx failed ($LASTEXITCODE)." }

    & $signtool sign /fd SHA256 /f $PfxPath /p $env:SCRIPTA_PFX_PASSWORD /tr $TimestampUrl /td SHA256 /d 'Scripta Windows 11 Explorer menu' $OutPath
    if ($LASTEXITCODE -ne 0) { throw "Signing Scripta.Identity.msix failed ($LASTEXITCODE)." }
    Write-Host "Built and signed $OutPath (version $packageVersion)"
} finally {
    Remove-Item $payload -Recurse -Force -ErrorAction SilentlyContinue
}
