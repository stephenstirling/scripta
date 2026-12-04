<#
  Run by the installer from the install folder: registers Scripta.Identity.msix over that folder so Windows 11
  shows Scripta in its own right-click menu, or with -Unregister removes it and releases ScriptaShell.dll.
  Never fails the install: Scripta works the same without it, and the classic menu under "Show more options"
  stays either way. What happened is written to %LOCALAPPDATA%\Scripta\explorer-menu.log.
#>
param([switch] $Unregister)

$ErrorActionPreference = 'Stop'
$name = 'StephenStirling.Scripta'
$folder = $PSScriptRoot
$log = Join-Path $env:LOCALAPPDATA 'Scripta\explorer-menu.log'

function Write-Log([string] $message) {
    New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] $message"
}

try {
    Get-AppxPackage -Name $name | Remove-AppxPackage
    if ($Unregister) {
        # Explorer runs the add-in in a COM surrogate (dllhost.exe) that keeps ScriptaShell.dll open for a while;
        # an update couldn't replace the file, or an uninstall remove it, until that process ends.
        $dll = Join-Path $folder 'ScriptaShell.dll'
        Get-Process dllhost -ErrorAction SilentlyContinue |
            Where-Object { try { $_.Modules.FileName -contains $dll } catch { $false } } |
            Stop-Process -Force -ErrorAction SilentlyContinue
        Write-Log 'Removed the Windows 11 menu.'
        exit 0
    }

    $package = Join-Path $folder 'Scripta.Identity.msix'
    $certificate = Join-Path $folder 'Scripta-signing.cer'
    if (-not (Test-Path $package) -or -not (Test-Path $certificate)) {
        Write-Log 'This build has no signed identity package; the menu stays under Show more options.'
        exit 0
    }

    # Windows registers a package only from a signer it trusts. This is Scripta's own self-made certificate,
    # shipped beside the package; trusting it for this user lets Windows accept packages it signed and nothing else.
    $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificate)
    $store = [System.Security.Cryptography.X509Certificates.X509Store]::new('TrustedPeople', 'CurrentUser')
    $store.Open('ReadWrite')
    try { $store.Add($cert) } finally { $store.Close() }

    Add-AppxPackage -Path $package -ExternalLocation $folder -ForceUpdateFromAnyVersion
    Write-Log "Registered the Windows 11 menu for $folder (certificate $($cert.Thumbprint))."
} catch {
    Write-Log "Could not change the Windows 11 menu: $($_.Exception.Message)"
}
exit 0
