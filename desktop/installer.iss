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
SetupAppRunningError=Paper Puppet đang mở, có thể đang ẩn ở góc đồng hồ.%n%nHãy chuột phải vào icon của app ở đó, chọn Thoát, rồi bấm OK để cài tiếp, hoặc Hủy để dừng.
UninstallAppRunningError=Paper Puppet đang mở, có thể đang ẩn ở góc đồng hồ.%n%nHãy chuột phải vào icon của app ở đó, chọn Thoát, rồi bấm OK để gỡ tiếp, hoặc Hủy để dừng.
ConfirmUninstall=Gỡ %1? Dữ liệu và cài đặt của bạn vẫn được giữ lại.
UninstalledAll=Đã gỡ %1. Dữ liệu của bạn vẫn còn.

[Tasks]
Name: desktopicon; Description: "Tạo biểu tượng trên màn hình nền"

[Files]
Source: "..\.out\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\Paper Puppet"; Filename: "{app}\Paper Puppet.exe"
Name: "{userdesktop}\Paper Puppet"; Filename: "{app}\Paper Puppet.exe"; Tasks: desktopicon

[UninstallDelete]
; Dữ liệu không bao giờ nằm ở đây.
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\server.old"

[Run]
Filename: "{app}\Paper Puppet.exe"; Description: "Mở Paper Puppet"; Flags: nowait postinstall skipifsilent

[Code]
var
  Moved, Installed: Boolean;

function Relaunch: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;

{ Agent đang nối thì giữ một tiến trình MCP chạy từ chính thư mục server, nên Windows không cho thay file.
  Chỉ dừng tiến trình có file chạy nằm trong thư mục đó, không đụng Node của chương trình khác. }
procedure StopAgents;
var
  Locator, Service, List, Item: Variant;
  I, Count: Integer;
  Dir, Path: String;
begin
  Dir := Lowercase(ExpandConstant('{app}\server\'));
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    List := Service.ExecQuery('SELECT * FROM Win32_Process WHERE ExecutablePath IS NOT NULL');
    Count := List.Count;
    for I := 0 to Count - 1 do
    try
      Item := List.ItemIndex(I);
      Path := Item.ExecutablePath;
      if Pos(Dir, Lowercase(Path)) = 1 then
      begin
        Log('Dừng ' + Path);
        Item.Terminate();
      end;
    except
      Log('Bỏ qua một tiến trình: ' + GetExceptionMessage);
    end;
  except
    Log('Không đọc được danh sách tiến trình: ' + GetExceptionMessage);
  end;
end;

{ App vừa đóng để cập nhật có thể mất vài giây mới tắt hẳn. Còn chạy thì Windows giữ file của nó. }
procedure WaitForApp(const Exe: String);
var
  Tries: Integer;
begin
  for Tries := 1 to 60 do
  try
    TFileStream.Create(Exe, fmOpenReadWrite or fmShareExclusive).Free;
    Exit;
  except
    Sleep(500);
  end;
end;

{ Dời cả thư mục server cũ đi trước khi chép: bản mới không lẫn file cũ, và hỏng giữa chừng thì còn bản cũ để trả lại. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Server: String;
  Tries: Integer;
begin
  Result := '';
  Server := ExpandConstant('{app}\server');
  if CheckForMutexes('PaperPuppetApp') then
  begin
    Result := 'Paper Puppet đang mở, có thể đang ẩn ở góc đồng hồ. Hãy chuột phải vào icon của app ở đó, chọn Thoát, rồi cài lại.';
    Exit;
  end;
  if not DirExists(Server) then Exit;
  if not FileExists(ExpandConstant('{app}\Paper Puppet.exe')) then
  begin
    Result := 'Thư mục này có sẵn một thư mục "server" không phải của Paper Puppet. Hãy quay lại chọn nơi khác để cài.';
    Exit;
  end;
  WaitForApp(ExpandConstant('{app}\Paper Puppet.exe'));
  DelTree(Server + '.old', True, True, True);
  for Tries := 1 to 20 do
  begin
    StopAgents;
    Moved := RenameFile(Server, Server + '.old');
    if Moved then Exit;
    Sleep(500);
  end;
  Result := 'Có chương trình đang dùng Paper Puppet, thường là một agent như Claude Code, Codex hay opencode. Hãy đóng agent đó rồi cài lại.';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Code: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    Installed := True;
    DelTree(ExpandConstant('{app}\server.old'), True, True, True);
  end;
  { App nhờ cập nhật thì mở lại app. Mục [Run] chạy trước khi dọn xong bản cũ, nên làm ở bước cuối cùng này. }
  if (CurStep = ssDone) and Relaunch then Exec(ExpandConstant('{app}\Paper Puppet.exe'), '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

procedure DeinitializeSetup;
var
  Code: Integer;
  App: String;
begin
  if Moved and not Installed then
  begin
    DelTree(ExpandConstant('{app}\server'), True, True, True);
    if not RenameFile(ExpandConstant('{app}\server.old'), ExpandConstant('{app}\server')) then Log('Không trả lại được server cũ');
  end;
  { Cập nhật hỏng thì mở lại bản cũ, đừng để chủ kênh ngồi trước màn hình trống. }
  if Relaunch and not Installed then
  try
    App := ExpandConstant('{app}\Paper Puppet.exe');
    if FileExists(App) then Exec(App, '', '', SW_SHOWNORMAL, ewNoWait, Code);
  except
    Log('Chưa biết app nằm ở đâu nên không mở lại');
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
  begin
    StopAgents;
    { Trùng Startup.Key và Startup.Name trong desktop/Core. }
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Paper Puppet');
    Sleep(1000);
  end;
end;
