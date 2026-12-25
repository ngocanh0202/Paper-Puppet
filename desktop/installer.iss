; Bộ cài Paper Puppet. Chạy sau `npm run app`:  iscc /DAppVersion=0.1.0 desktop\installer.iss
; Lưu file này dạng UTF-8 có BOM, nếu không Inno Setup đọc sai dấu tiếng Việt.
#ifndef AppVersion
  #error Thiếu /DAppVersion=<phiên bản trong package.json>
#endif

[Setup]
AppId={{6E0B2B5E-4C1D-4C52-9E0B-7A7C6F1D3A20}
AppName=Paper Puppet
AppVersion={#AppVersion}
AppVerName=Paper Puppet {#AppVersion}
AppPublisher=Paper Puppet
VersionInfoVersion={#AppVersion}
; Cài cho riêng người dùng, không cần quyền quản trị.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Paper Puppet
DisableProgramGroupPage=yes
DisableWelcomePage=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
; App đang mở thì nhắc đóng, không tự tắt: có thể đang xuất video dở.
AppMutex=PaperPuppetApp
CloseApplications=no
SetupIconFile=PaperPuppet\Assets\app.ico
UninstallDisplayIcon={app}\Paper Puppet.exe
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
OutputDir=..\.out
OutputBaseFilename=Paper-Puppet-Setup-{#AppVersion}

[Messages]
SetupAppTitle=Cài Paper Puppet
SetupWindowTitle=Cài %1
UninstallAppTitle=Gỡ Paper Puppet
UninstallAppFullTitle=Gỡ %1
ButtonBack=< Q&uay lại
ButtonNext=&Tiếp >
ButtonInstall=&Cài
ButtonCancel=Hủy
ButtonYes=&Có
ButtonNo=&Không
ButtonFinish=&Xong
ButtonBrowse=&Chọn...
ExitSetupTitle=Dừng cài
ExitSetupMessage=Chưa cài xong. Dừng lại thì Paper Puppet chưa dùng được.%n%nDừng cài?
WelcomeLabel1=Cài [name]
WelcomeLabel2=Chương trình sẽ cài [name/ver] cho riêng tài khoản của bạn, không cần quyền quản trị.%n%nKịch bản, hình và video của bạn nằm ở thư mục riêng, cài đè hay gỡ app đều không đụng tới.
ClickNext=Bấm Tiếp để đi tiếp, hoặc Hủy để dừng.
WizardSelectDir=Cài vào đâu
SelectDirDesc=Chọn nơi để [name]
SelectDirLabel3=[name] sẽ được cài vào thư mục này.
SelectDirBrowseLabel=Bấm Tiếp để dùng thư mục này. Muốn đổi thì bấm Chọn.
WizardSelectTasks=Tùy chọn
SelectTasksDesc=Làm thêm việc gì
SelectTasksLabel2=Chọn việc muốn làm thêm rồi bấm Tiếp.
WizardReady=Sẵn sàng cài
ReadyLabel1=Đã đủ thông tin để cài [name].
ReadyLabel2a=Bấm Cài để bắt đầu, hoặc Quay lại nếu muốn đổi.
ReadyLabel2b=Bấm Cài để bắt đầu.
WizardInstalling=Đang cài
InstallingLabel=Đang chép [name] vào máy, đợi một chút.
FinishedHeadingLabel=Đã cài xong [name]
FinishedLabel=Mở Paper Puppet từ menu Start.
FinishedLabelNoIcons=Mở Paper Puppet từ menu Start.
ClickFinish=Bấm Xong để đóng.
SetupAppRunningError=Paper Puppet đang mở.%n%nHãy đóng app rồi bấm OK để cài tiếp, hoặc Hủy để dừng.
UninstallAppRunningError=Paper Puppet đang mở.%n%nHãy đóng app rồi bấm OK để gỡ tiếp, hoặc Hủy để dừng.
ConfirmUninstall=Gỡ %1? Dữ liệu và cài đặt của bạn vẫn được giữ lại.
UninstalledAll=Đã gỡ %1. Dữ liệu của bạn vẫn còn.

[Tasks]
Name: desktopicon; Description: "Tạo biểu tượng trên màn hình nền"

[InstallDelete]
; Bản cũ có thể có file mà bản mới đã bỏ. Dữ liệu không bao giờ nằm ở đây.
Type: filesandordirs; Name: "{app}\server"

[Files]
Source: "..\.out\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\Paper Puppet"; Filename: "{app}\Paper Puppet.exe"
Name: "{userdesktop}\Paper Puppet"; Filename: "{app}\Paper Puppet.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Paper Puppet.exe"; Description: "Mở Paper Puppet"; Flags: nowait postinstall skipifsilent
