; Script generated for FlashX npmBuilder v1.6.0 Inno Setup Installer
#define MyAppName "FlashX npmBuilder"
#define MyAppVersion "1.6.0"
#define MyAppPublisher "Tech Realtime & FlashX Systems"
#define MyAppURL "https://github.com/TechRealtime/flash-npmbuilder"
#define MyAppExeName "FlashXService.exe"

[Setup]
AppId={{9F82A45B-2591-427E-97BD-7D0668FEAC20}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
LicenseFile=C:\Intel\Antigraity\FlashX npmBuilder\LICENSE.txt
OutputDir=C:\Intel\Antigraity\FlashX npmBuilder\installer_output
OutputBaseFilename=FlashX_npmBuilder_Setup_v1.6.0
SetupIconFile=C:\Intel\Antigraity\FlashX npmBuilder\Icons\installer_icon_16x16-to-256x256_multilayer_ico.ico
UninstallDisplayIcon={app}\Icons\uninstaller_icon_16x16-to-256x256_multilayer_ico.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline dialog
DisableProgramGroupPage=auto
CloseApplications=yes
RestartApplications=no
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
SetupMutex=Global\FlashX_npmBuilder_Setup_Mutex

; Complete PE Version Information (Satisfies Windows Defender & SmartScreen)
VersionInfoVersion=1.6.0.0
VersionInfoCompany=Tech Realtime & FlashX Systems
VersionInfoDescription=FlashX npmBuilder Setup
VersionInfoTextVersion=1.6.0.0
VersionInfoCopyright=Copyright (C) 2026 Tech Realtime & FlashX Systems
VersionInfoProductName=FlashX npmBuilder
VersionInfoProductVersion=1.6.0.0

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "startup"; Description: "Start FlashX npmBuilder automatically with Windows"; GroupDescription: "System Integration:"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\frontend"
Type: filesandordirs; Name: "{app}\_internal"
Type: filesandordirs; Name: "{app}\Icons"

[Files]
Source: "C:\Intel\Antigraity\FlashX npmBuilder\backend\dist\FlashXService\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "C:\Intel\Antigraity\FlashX npmBuilder\frontend\dist\*"; DestDir: "{app}\_internal\frontend\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "C:\Intel\Antigraity\FlashX npmBuilder\frontend\dist\*"; DestDir: "{app}\frontend\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "C:\Intel\Antigraity\FlashX npmBuilder\Icons\*"; DestDir: "{app}\Icons"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\Icons\main_app.ico"
Name: "{group}\FlashX npmBuilder Manager"; Filename: "{app}\FlashXManager.exe"; IconFilename: "{app}\Icons\main_app.ico"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"; IconFilename: "{app}\Icons\uninstaller_icon_16x16-to-256x256_multilayer_ico.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\Icons\main_app.ico"; Tasks: desktopicon
Name: "{autodesktop}\FlashX npmBuilder Manager"; Filename: "{app}\FlashXManager.exe"; IconFilename: "{app}\Icons\main_app.ico"; Tasks: desktopicon

[Registry]
; Configure Windows Startup Run key if user selects the startup task
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "FlashX npmBuilder"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
function InitializeSetup(): Boolean;
var
  ErrorCode: Integer;
begin
  // Terminate any running instance of FlashXService or FlashXManager so files are unlocked for updating
  Exec('cmd.exe', '/c taskkill /F /IM FlashXService.exe /IM FlashXManager.exe >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ErrorCode);
  Result := True;
end;

function InitializeUninstall(): Boolean;
var
  ErrorCode: Integer;
begin
  Exec('cmd.exe', '/c taskkill /F /IM FlashXService.exe /IM FlashXManager.exe >nul 2>&1', '', SW_HIDE, ewWaitUntilTerminated, ErrorCode);
  Result := True;
end;
