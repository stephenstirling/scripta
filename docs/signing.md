# How Scripta's downloads are signed

Scripta signs its own programs: `Scripta.exe`, the setup (`Scripta-<version>-setup-x64.exe`) and the uninstaller
the setup writes. The signature shows the files haven't been changed since the release build made them.

The certificate is Scripta's own (self-signed), as Porta's and Integra's are. Windows doesn't know it, so it never
treats Scripta as "verified"; Scripta never asks anyone to add the certificate to Windows' trusted list and never
adds it itself. Instead, each release carries:

- `Scripta-signing.cer`, the public certificate;
- `integra-app.json`, which names the certificate's thumbprint, so Integra checks that the setup it downloaded is
  signed by exactly that certificate before it runs it.

The thumbprint is also shown in the README, so anyone can check a download by hand: right-click the file,
Properties > Digital Signatures > Details > View Certificate > Details > Thumbprint.

## Making the certificate (once)

The private key never goes into the project. Only the GitHub release build can use it, through two repository
secrets. `installer/New-SigningCert.ps1` makes the certificate on your PC and hands both secrets to GitHub without
showing the password.

## How builds use it

- A release build (a `v*` tag) signs with the certificate from the secrets, and stops if they are missing, if
  `integra-app.json` names a different thumbprint, or if the README doesn't show it.
- Every other build signs with a throwaway certificate made on the build machine, so signing is tested on every
  build. Nothing signed with it is released.
- The key is written to the build machine only for the build and deleted at the end, whatever happens.
