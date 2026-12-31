<#
  Signs Scripta's own programs (Scripta.exe, the setup and its uninstaller) with the certificate in
  $env:SCRIPTA_PFX_PATH, whose password is in $env:SCRIPTA_PFX_PASSWORD, and checks each signature.
  The release build calls it directly for Scripta.exe, and Inno Setup calls it (SignTool in Scripta.iss) for the
  setup and the uninstaller it writes. The password stays in the environment: never on a command line or in a log.

  Each file must end up signed by exactly that certificate and timestamped, so a signature stays valid after the
  certificate expires. The certificate is never added to a Windows certificate store.
#>
param(
    [Parameter(Mandatory, Position = 0, ValueFromRemainingArguments)] [string[]] $Files,
    [string] $TimestampUrl = 'http://timestamp.digicert.com'
)
$ErrorActionPreference = 'Stop'

$pfx = $env:SCRIPTA_PFX_PATH
if (-not $pfx -or -not (Test-Path $pfx)) { throw 'SCRIPTA_PFX_PATH does not name the signing certificate (.pfx).' }
if (-not $env:SCRIPTA_PFX_PASSWORD) { throw 'SCRIPTA_PFX_PASSWORD is not set.' }

$signtool = @(
    Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue
) | Sort-Object { [version]($_.Directory.Parent.Name -replace '[^\d.]', '') } -Descending | Select-Object -First 1
if (-not $signtool) { throw 'signtool.exe not found (needs the Windows SDK).' }

$expected = (New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $pfx, $env:SCRIPTA_PFX_PASSWORD).Thumbprint

foreach ($file in $Files) {
    $path = (Resolve-Path $file).Path
    $signed = $false
    foreach ($try in 1..3) {   # the timestamp server is a free public service and sometimes hiccups
        & $signtool.FullName sign /fd SHA256 /f $pfx /p $env:SCRIPTA_PFX_PASSWORD /tr $TimestampUrl /td SHA256 /d 'Scripta' $path | Out-Null
        if ($LASTEXITCODE -eq 0) { $signed = $true; break }
        Start-Sleep -Seconds (5 * $try)
    }
    if (-not $signed) { throw "Signing $([IO.Path]::GetFileName($path)) failed." }

    # Signed by this certificate, intact and timestamped. A self-signed certificate isn't trusted by Windows, so
    # UnknownError (untrusted root) is the expected status; anything else means the signature itself is wrong.
    $sig = Get-AuthenticodeSignature $path
    if (-not $sig.SignerCertificate -or $sig.SignerCertificate.Thumbprint -ne $expected) { throw "$([IO.Path]::GetFileName($path)) is not signed by the expected certificate." }
    if ($sig.Status -notin 'Valid', 'UnknownError') { throw "$([IO.Path]::GetFileName($path)) has a bad signature ($($sig.Status): $($sig.StatusMessage))." }
    if (-not $sig.TimeStamperCertificate) { throw "$([IO.Path]::GetFileName($path)) has no timestamp." }
    Write-Host "Signed and timestamped: $([IO.Path]::GetFileName($path)) ($expected)"
}
