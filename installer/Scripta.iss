; Scripta's Windows installer (Inno Setup 6). Built by .github/workflows/windows.yml:
;   ISCC.exe /DAppVersion=3.2.0 /DSourceDir=<folder holding Scripta.exe, app\, runtime\, tools\> installer\Scripta.iss
;
; Installs for the current user by default (%LOCALAPPDATA%\Programs\Scripta, no administrator prompt), so Integra
; can update it silently; the first page offers "all users" (Program Files) instead. Either way Scripta gets a
; Start menu entry, an optional desktop icon and an entry in Settings > Apps > Installed apps with Uninstall.
; Settings, sign-ins and logs live in %LOCALAPPDATA%\Scripta, which the launcher owns: uninstalling leaves them.
;
; Integra installs it with: /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CURRENTUSER

#ifndef AppVersion
  #error Pass /DAppVersion=x.y.z
#endif
#ifndef SourceDir
  #error Pass /DSourceDir=<packaged Scripta folder>
#endif

[Setup]
; Never change AppId: it is how Windows and later versions recognise an existing install.
AppId={{6F0C2E1D-8B47-4C3A-9E55-2D7A41B9C083}
AppName=Scripta
AppVersion={#AppVersion}
AppVerName=Scripta {#AppVersion}
AppPublisher=Stephen Stirling
AppPublisherURL=https://github.com/stephenstirling/scripta
AppSupportURL=https://github.com/stephenstirling/scripta/issues
AppUpdatesURL=https://github.com/stephenstirling/scripta/releases
VersionInfoVersion={#AppVersion}
VersionInfoProductName=Scripta
VersionInfoDescription=Scripta Setup

DefaultDirName={autopf}\Scripta
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763

UninstallDisplayName=Scripta
UninstallDisplayIcon={app}\Scripta.exe
SetupIconFile=..\launcher\Scripta\Scripta.ico
WizardStyle=modern
LicenseFile=..\LICENSE

OutputDir=..\release
OutputBaseFilename=Scripta-{#AppVersion}-setup-x64
; Several GB of bundled programs: lzma2 at "fast" with threads keeps the build inside the job's time limit,
; and solid compression still makes the download smaller than the old zip.
Compression=lzma2/fast
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4

; Scripta is closed by its own --quit (see [Code]) before files are replaced, which also stops the engine
; behind the window; Windows' Restart Manager can't see that the two belong together.
; Scripta registers as a PDF program (see [Registry]); Windows refreshes Open with and Default apps afterwards.
ChangesAssociations=yes
CloseApplications=no
RestartApplications=no

; Java's startup cache (app\scripta.aot) only fits jars with the exact timestamps it was recorded with. By default
; Inno Setup rounds timestamps to 2 seconds and applies them in local time, so they would shift with the PC's time zone.
TimeStampRounding=0
TimeStampsInUTC=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[InstallDelete]
; An update replaces these folders whole, so files a newer version dropped (old jars, old tool versions) don't linger.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\tools"
Type: filesandordirs; Name: "{app}\Assets"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Registry]
; Scripta as a program that opens PDFs, so it is offered in Open with and in Settings > Apps > Default apps.
; Windows doesn't let a program make itself the default: the person chooses it there (Integra's "Set as default...").
; HKA is the current user's or the machine's registry, matching the install mode; uninstalling removes it all.
Root: HKA; Subkey: "Software\Classes\Scripta.PDF"; ValueType: string; ValueData: "PDF Document"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\Scripta.PDF"; ValueType: string; ValueName: "FriendlyTypeName"; ValueData: "PDF Document"
; PDFs get a document icon of their own (launcher/Scripta/ScriptaPdf.ico); the app keeps logo C.
Root: HKA; Subkey: "Software\Classes\Scripta.PDF\DefaultIcon"; ValueType: string; ValueData: "{app}\ScriptaPdf.ico"
Root: HKA; Subkey: "Software\Classes\Scripta.PDF\shell\open\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.pdf\OpenWithProgids"; ValueType: string; ValueName: "Scripta.PDF"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\Applications\Scripta.exe"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\Applications\Scripta.exe\SupportedTypes"; ValueType: string; ValueName: ".pdf"; ValueData: ""
Root: HKA; Subkey: "Software\Classes\Applications\Scripta.exe\shell\open\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" ""%1"""
Root: HKA; Subkey: "Software\Scripta\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Scripta\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "View, edit, combine and convert PDFs"
Root: HKA; Subkey: "Software\Scripta\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Scripta\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pdf"; ValueData: "Scripta.PDF"
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "Scripta"; ValueData: "Software\Scripta\Capabilities"; Flags: uninsdeletevalue
; Right-click "Combine into one PDF" on any selection of PDFs. Explorer starts one Scripta per selected file; the
; first collects the others' files (FileRequest, HostFiles) and opens them together in the merge tool. Without a
; signed package, Windows 11 lists it under "Show more options".
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCombine"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Combine into one PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCombine"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCombine"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCombine\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --combine ""%1"""
; The same pattern for the other actions FileRequest knows (keep the two in step): Compress and Make searchable
; on PDFs, and Convert to PDF on the documents, spreadsheets, slides and pictures the Convert tool reads.
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCompress"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Compress with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCompress"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCompress"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaCompress\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --compress ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaOcr"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Make searchable with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaOcr"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaOcr"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\ScriptaOcr\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --ocr ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.doc\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.doc\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.doc\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.doc\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.docx\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odt\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odt\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odt\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odt\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.rtf\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.rtf\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.rtf\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.rtf\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.txt\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.md\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.md\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.md\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.md\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.html\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.html\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.html\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.html\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.htm\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.htm\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.htm\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.htm\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xls\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xls\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xls\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xls\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xlsx\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xlsx\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xlsx\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.xlsx\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ods\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ods\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ods\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ods\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.csv\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.csv\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.csv\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.csv\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ppt\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ppt\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ppt\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.ppt\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.pptx\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odp\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odp\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odp\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.odp\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.png\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpg\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.jpeg\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.gif\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.gif\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.gif\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.gif\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.bmp\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.bmp\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.bmp\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.bmp\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tif\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tif\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tif\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tif\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tiff\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tiff\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tiff\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.tiff\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.webp\shell\ScriptaConvert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "Convert to PDF with Scripta"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.webp\shell\ScriptaConvert"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\Scripta.exe,0"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.webp\shell\ScriptaConvert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKA; Subkey: "Software\Classes\SystemFileAssociations\.webp\shell\ScriptaConvert\command"; ValueType: string; ValueData: """{app}\Scripta.exe"" --convert ""%1"""

[Icons]
; The id ties the taskbar button, jump list and notifications to this shortcut; it must equal AppIdentity in the
; launcher, or Windows drops Scripta's notifications.
Name: "{autoprograms}\Scripta"; Filename: "{app}\Scripta.exe"; AppUserModelID: "StephenStirling.Scripta"
Name: "{autodesktop}\Scripta"; Filename: "{app}\Scripta.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Scripta.exe"; Description: "{cm:LaunchProgram,Scripta}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Anything the program folder gained after installing. %LOCALAPPDATA%\Scripta (the user's data) is not touched.
Type: filesandordirs; Name: "{app}"

[Code]
procedure QuitScripta(const Exe: String);
var
  Code: Integer;
begin
  if FileExists(Exe) then
    Exec(Exe, '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

// Windows 11's own right-click menu: Register-ExplorerMenu.ps1 registers the signed identity package over the
// install folder, or removes it. It never fails the install; it logs to %LOCALAPPDATA%\Scripta\explorer-menu.log.
procedure ExplorerMenu(const Arguments: String);
var
  Script: String;
  Code: Integer;
begin
  Script := ExpandConstant('{app}\Register-ExplorerMenu.ps1');
  if FileExists(Script) then
    Exec('powershell.exe', '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + Script + '" ' + Arguments,
      '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

// An update first removes the old registration, which also frees the old ScriptaShell.dll for replacing.
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  QuitScripta(ExpandConstant('{app}\Scripta.exe'));
  ExplorerMenu('-Unregister');
  Result := '';
end;

// Keep in step with PrintWatcher and ScriptaPrinter in the launcher.
const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  PrinterRunValue = 'ScriptaPrinter';
  PrinterKey = 'SYSTEM\CurrentControlSet\Control\Print\Printers\Scripta';

const
  SHCNE_UPDATEDIR = $00001000;
  SHCNE_UPDATEITEM = $00002000;
  SHCNE_ASSOCCHANGED = $08000000;
  SHCNF_IDLIST = $0000;
  SHCNF_PATHW = $0005;
  SHCNF_FLUSH = $1000;

procedure SHChangeNotify(EventId: Integer; Flags: Cardinal; Item1: String; Item2: Cardinal);
  external 'SHChangeNotify@shell32.dll stdcall';
procedure SHChangeNotifyNoItems(EventId: Integer; Flags: Cardinal; Item1: Cardinal; Item2: Cardinal);
  external 'SHChangeNotify@shell32.dll stdcall';

// Scripta's icons keep their paths across an update (Scripta.exe for the shortcuts and the Explorer menu items,
// ScriptaPdf.ico for PDF files), so Windows would go on showing the icons it cached for them. This tells Explorer the
// exe, the Start menu entry and the taskbar pins changed, and that file types changed (which redraws PDFs already on
// the desktop and in open folders), then has Windows rebuild its icon cache (ie4uinit -show, its own tool for this)
// so nobody keeps an old icon after updating. Which app opens PDFs is the person's choice and isn't touched.
procedure RefreshIcons();
var
  Code: Integer;
begin
  SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW or SHCNF_FLUSH, ExpandConstant('{app}\Scripta.exe'), 0);
  SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW or SHCNF_FLUSH, ExpandConstant('{autoprograms}\Scripta.lnk'), 0);
  SHChangeNotify(SHCNE_UPDATEDIR, SHCNF_PATHW or SHCNF_FLUSH,
    ExpandConstant('{userappdata}\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'), 0);
  SHChangeNotifyNoItems(SHCNE_ASSOCCHANGED, SHCNF_IDLIST or SHCNF_FLUSH, 0, 0);
  if Exec(ExpandConstant('{sys}\ie4uinit.exe'), '-show', '', SW_HIDE, ewWaitUntilTerminated, Code) then
    Log(Format('Icon cache refreshed (ie4uinit -show exited %d)', [Code]))
  else
    Log('Could not run ie4uinit -show; Windows refreshes its icon cache on its own later');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Command: String;
  Code: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    ExplorerMenu('');
    RefreshIcons();
    // Setup closed the print watcher (Scripta.exe --quit) to replace Scripta.exe; start it again if it was on.
    if RegQueryStringValue(HKCU, RunKey, PrinterRunValue, Command) then
      Exec(ExpandConstant('{app}\Scripta.exe'), '--print-watch', '', SW_HIDE, ewNoWait, Code);
  end;
end;

// The printer belongs to the PC, not the program folder: removing it needs an administrator, so Windows asks.
procedure RemovePrinter();
var
  Code: Integer;
begin
  RegDeleteValue(HKCU, RunKey, PrinterRunValue);
  if RegKeyExists(HKLM, PrinterKey) then
    ShellExec('runas', 'powershell.exe',
      '-NoProfile -NonInteractive -WindowStyle Hidden -Command "Get-Printer -Name ''Scripta'' -ErrorAction SilentlyContinue | Remove-Printer; ' +
      'Get-PrinterPort -Name ''' + ExpandConstant('{localappdata}\Scripta\printed\incoming.pdf') + ''' -ErrorAction SilentlyContinue | Remove-PrinterPort"',
      '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function InitializeUninstall(): Boolean;
begin
  QuitScripta(ExpandConstant('{app}\Scripta.exe'));
  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    ExplorerMenu('-Unregister');
    RemovePrinter();
  end;
end;
