using System.Diagnostics;
using System.Numerics;
using System.Text.Json;
using Microsoft.UI.Dispatching;
using Microsoft.UI.Input;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Microsoft.Windows.AppNotifications;
using Microsoft.Windows.AppNotifications.Builder;
using Microsoft.Windows.Storage.Pickers;
using PaperPuppet.Core;
using Windows.Graphics;
using VirtualKey = Windows.System.VirtualKey;
using VirtualKeyModifiers = Windows.System.VirtualKeyModifiers;

namespace PaperPuppet;

public sealed record Screen(string Tab, string Name, string Glyph);

public sealed partial class MainWindow : Window
{
    const int MinWidth = 1100, MinHeight = 700;

    readonly ServerOptions options = Places.Server();
    readonly ServerHost server;
    readonly StatusWatcher watcher = new();
    readonly UpdateGate gate = new(Places.Home);
    readonly DispatcherQueueTimer clock;
    readonly nint handle;
    Browser? browser;
    StatusView? status;
    string tab = "studio";
    string theme = "system";
    bool picking, asking, deciding, closing, polling;
    readonly Tray tray;
    /// <summary>Chủ kênh muốn bấm X thì ẩn xuống khay.</summary>
    bool keep = true;
    bool? startup;
    /// <summary>Mở cùng Windows nên cửa sổ chưa hiện lần nào. Trang chưa nạp được cho tới khi hiện.</summary>
    internal bool Asleep { get; private set; }
    bool pageWaits, maximize;
    TaskCompletionSource<bool>? settled;

    public MainWindow(bool asleep)
    {
        Asleep = asleep;
        InitializeComponent();
        handle = WinRT.Interop.WindowNative.GetWindowHandle(this);
        Main.ItemsSource = new Screen[]
        {
            new("studio", "Tập phim", "\uE8B2"), new("script", "Kịch bản", "\uE8A5"), new("style", "Style", "\uE790"), new("character", "Nhân vật", "\uE77B"),
            new("library", "Kho", "\uEB9F"), new("video", "Dựng video", "\uE714"),
        };
        Bottom.ItemsSource = new Screen[] { new("settings", "Cài đặt", "\uE713") };
        NewPath.Text = Places.NewData;

        ExtendsContentIntoTitleBar = true;
        SetTitleBar(Bar);
        AppWindow.SetIcon(Path.Combine(AppContext.BaseDirectory, "Assets", "app.ico"));
        AppWindow.Closing += OnClosing;
        Directory.CreateDirectory(Places.Home);
        PlaceWindow();
        AddKeys();
        ListenToNotifications();
        // Vạch chỉ trượt khi Windows cho chuyển động.
        if (Puppet.Moves) Marker.TranslationTransition = new Vector3Transition { Duration = TimeSpan.FromMilliseconds(180) };
        else Cover.OpacityTransition = null;
        Rail.SizeChanged += (_, _) => MoveMarker();
        Root.ActualThemeChanged += (_, _) => browser?.Paint(Root.ActualTheme);

        tray = new Tray(Path.Combine(AppContext.BaseDirectory, "Assets", "app.ico"), Native.GetDpiForWindow(handle));
        tray.Opened += () => DispatcherQueue.TryEnqueue(() => BringToFront(null));
        tray.Quit += () => DispatcherQueue.TryEnqueue(() => _ = CloseAsync(null));
        server = new ServerHost(options);
        server.Changed += () => DispatcherQueue.TryEnqueue(OnServerChanged);
        clock = DispatcherQueue.CreateTimer();
        clock.Interval = TimeSpan.FromSeconds(2);
        clock.Tick += (_, _) => _ = PollAsync();
        _ = OpenAsync();
    }

    // ---- Khởi động

    async Task OpenAsync()
    {
        try
        {
            var saved = ShellSettings.Read(Places.Home);
            SetTheme(saved.Theme);
            tray.Show(keep = saved.Tray);
            // Không có icon dưới khay thì phải hiện cửa sổ, nếu không app chạy mà không ai thấy.
            if (!keep) Asleep = false;
            if (saved.DataDir is null && options.Environment["PAPER_PUPPET_DATA"] is null)
            {
                Asleep = false;
                Show(FirstRun);
                StartNew.Focus(FocusState.Programmatic);
                return;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Asleep = false;
            Complain("Không đọc được cài đặt", e.Message, false);
            return;
        }
        await Task.Run(server.StartAsync);
    }

    async void OnServerChanged()
    {
        if (closing) return;
        switch (server.State)
        {
            case ServerState.Starting:
                clock.Stop();
                Show(Waiting);
                _ = ExplainWaitAsync();
                break;
            case ServerState.Failed when server.Failure is { } failure:
                clock.Stop();
                Complain(failure.Kind switch
                {
                    FailureKind.DataFolder => "Không mở được thư mục dữ liệu",
                    FailureKind.PortBusy => "Paper Puppet đang chạy ở chỗ khác",
                    FailureKind.Timeout => "Mở mãi chưa xong",
                    _ => "Paper Puppet gặp lỗi",
                }, failure.Message, failure.Kind == FailureKind.DataFolder);
                break;
            case ServerState.Ready:
                // Server đã nhớ nơi để dữ liệu. Giữ biến này thì lần bật lại sau sẽ đè lên thư mục chọn trong Cài đặt.
                options.Environment["PAPER_PUPPET_DATA"] = null;
                if (Asleep) pageWaits = true;
                else await ShowPageAsync();
                clock.Start();
                await PollAsync();
                break;
        }
    }

    async Task ExplainWaitAsync()
    {
        WaitingText.Text = "Đang mở xưởng";
        await Task.Delay(TimeSpan.FromSeconds(8));
        if (server.State == ServerState.Starting && !closing) WaitingText.Text = "Đang mở xưởng. Lần đầu sau khi cài có thể mất khoảng một phút";
    }

    async Task ShowPageAsync()
    {
        try
        {
            if (browser is null)
            {
                browser = new Browser(server.Url, Path.Combine(Places.Home, "webview"));
                browser.Said += OnPage;
                browser.Failed += message =>
                {
                    WebHost.Children.Clear();
                    browser = null;
                    Complain("Phần hiển thị bị lỗi", message, false);
                };
                WebHost.Children.Add(browser.View);
                await browser.StartAsync();
                browser.Paint(Root.ActualTheme);
                browser.Prefer(theme);
            }
            browser.Open();
        }
        catch (Exception e)
        {
            WebHost.Children.Clear();
            browser = null;
            Complain("Không mở được trang", $"Paper Puppet cần Microsoft Edge WebView2 Runtime, có sẵn trong Windows 11. ({e.Message})", false);
        }
    }

    void Show(FrameworkElement part)
    {
        foreach (var x in new FrameworkElement[] { Waiting, Trouble, FirstRun }) x.Visibility = x == part ? Visibility.Visible : Visibility.Collapsed;
        Greeter.Talking = part == Waiting;
        // Có việc phải làm trên lớp phủ thì trang bên dưới không được nhận phím. Lúc chờ thì trang vẫn phải nạp.
        WebHost.Visibility = part == Waiting ? Visibility.Visible : Visibility.Collapsed;
        Cover.Visibility = Visibility.Visible;
        Cover.Opacity = 1;
        Cover.IsHitTestVisible = true;
        Rail.IsHitTestVisible = false;
        Main.IsEnabled = Bottom.IsEnabled = false;
        SetDoing(null);
    }

    void Uncover()
    {
        Greeter.Talking = false;
        Cover.Opacity = 0;
        Cover.IsHitTestVisible = false;
        // Lớp phủ đã trong suốt nhưng còn đó thì nút bên trong vẫn nhận phím Tab.
        foreach (var x in new FrameworkElement[] { Trouble, FirstRun }) x.Visibility = Visibility.Collapsed;
        Rail.IsHitTestVisible = true;
        Main.IsEnabled = Bottom.IsEnabled = true;
    }

    void Complain(string title, string text, bool folder)
    {
        (TroubleTitle.Text, TroubleText.Text) = (title, text);
        OtherFolder.Visibility = folder ? Visibility.Visible : Visibility.Collapsed;
        ShowLog.Visibility = File.Exists(Places.Log) ? Visibility.Visible : Visibility.Collapsed;
        Show(Trouble);
        Again.Focus(FocusState.Programmatic);
        if (!AppWindow.IsVisible) Notify(new(title, text, "settings"));
    }

    async void OnRetry(object sender, RoutedEventArgs e)
    {
        // Lỗi của phần hiển thị thì server vẫn đang chạy.
        if (server.State == ServerState.Ready) { Show(Waiting); await ShowPageAsync(); }
        else await OpenAsync();
    }

    void OnShowLog(object sender, RoutedEventArgs e) => Explorer($"/select,\"{Places.Log}\"");

    async void OnStartNew(object sender, RoutedEventArgs e) => await UseDataAsync(Places.NewData);

    async void OnChooseFolder(object sender, RoutedEventArgs e)
    {
        if (await PickFolderAsync(null) is { } folder) await UseDataAsync(folder);
    }

    async Task UseDataAsync(string folder)
    {
        options.Environment["PAPER_PUPPET_DATA"] = folder;
        await OpenAsync();
    }

    // ---- Nói chuyện với trang

    async void OnPage(PageMessage message)
    {
        switch (message)
        {
            case PageMessage.Ready m:
                Uncover();
                SetTab(m.Name);
                browser?.View.Focus(FocusState.Programmatic);
                break;
            case PageMessage.Tab m: SetTab(m.Name); break;
            case PageMessage.Theme m: SetTheme(m.Name); break;
            case PageMessage.Settled m: settled?.TrySetResult(m.Unsaved); break;
            case PageMessage.Pick m:
                var path = await PickFolderAsync(m.From);
                browser?.Tell(new { type = "picked", id = m.Id, path });
                break;
            // Chỉ mở thư mục: trang không được chạy file nào.
            case PageMessage.Open m when Directory.Exists(m.Path): Explorer($"\"{Path.GetFullPath(m.Path)}\""); break;
            case PageMessage.Reveal m when DataFiles.Find(status?.DataDir ?? "", m.File) is { } file: Explorer($"/select,\"{file}\""); break;
        }
    }

    void Go(string to)
    {
        if (server.State == ServerState.Ready && Cover.Opacity == 0) browser?.Tell(new { type = "go", tab = to });
    }

    void SetTab(string name)
    {
        tab = name;
        picking = true;
        Main.SelectedItem = ((Screen[])Main.ItemsSource).FirstOrDefault(s => s.Tab == name);
        Bottom.SelectedItem = ((Screen[])Bottom.ItemsSource).FirstOrDefault(s => s.Tab == name);
        picking = false;
        MoveMarker();
    }

    void OnScreenPicked(object sender, SelectionChangedEventArgs e)
    {
        if (picking || e.AddedItems.FirstOrDefault() is not Screen screen) return;
        SetTab(screen.Tab);
        Go(screen.Tab);
    }

    void MoveMarker()
    {
        var list = Bottom.SelectedItem is null ? Main : Bottom;
        if (list.SelectedItem is null || list.ContainerFromItem(list.SelectedItem) is not FrameworkElement item) return;
        var top = item.TransformToVisual(Rail).TransformPoint(default).Y - Rail.Padding.Top + (item.ActualHeight - Marker.Height) / 2;
        Marker.Translation = new Vector3(0, (float)top, 0);
        Marker.Visibility = Visibility.Visible;
    }

    void SetTheme(string name)
    {
        theme = name;
        Root.RequestedTheme = name switch { "light" => ElementTheme.Light, "dark" => ElementTheme.Dark, _ => ElementTheme.Default };
        AppWindow.TitleBar.PreferredTheme = name switch { "light" => TitleBarTheme.Light, "dark" => TitleBarTheme.Dark, _ => TitleBarTheme.UseDefaultAppMode };
        browser?.Paint(Root.ActualTheme);
        browser?.Prefer(name);
    }

    void AddKeys()
    {
        // Khi con trỏ ở trong trang thì trang tự bắt các phím này; đây là lúc con trỏ ở cột trái.
        void Add(VirtualKey key, string to)
        {
            var k = new KeyboardAccelerator { Key = key, Modifiers = VirtualKeyModifiers.Control };
            k.Invoked += (_, e) => { e.Handled = true; Go(to); };
            Root.KeyboardAccelerators.Add(k);
        }
        Root.KeyboardAcceleratorPlacementMode = KeyboardAcceleratorPlacementMode.Hidden;
        foreach (var (i, to) in PageMessage.Tabs.Take(6).Index()) Add(VirtualKey.Number1 + i, to);
        Add((VirtualKey)188, "settings"); // dấu phẩy
    }

    async Task<string?> PickFolderAsync(string? from)
    {
        if (asking) return null;
        asking = true;
        try
        {
            var picker = new FolderPicker(AppWindow.Id) { CommitButtonText = "Chọn thư mục này" };
            if (from is not null && Directory.Exists(from)) picker.SuggestedStartFolder = from;
            return (await picker.PickSingleFolderAsync())?.Path;
        }
        finally { asking = false; }
    }

    static void Explorer(string arguments) => Process.Start(new ProcessStartInfo("explorer.exe", arguments) { UseShellExecute = false })?.Dispose();

    // ---- Trạng thái và thông báo

    async Task PollAsync()
    {
        if (polling || server.State != ServerState.Ready) return;
        polling = true;
        try
        {
            if (await server.StatusAsync() is not { } now || closing) return;
            status = now;
            SetDoing(now);
            ShowNewer(now.Update);
            Follow(now);
            // Tắt icon lúc cửa sổ đang ẩn, ví dụ qua MCP: hiện lại để còn chỗ bấm.
            if (!keep && !AppWindow.IsVisible) BringToFront(null);
            if (gate.Next(now) is { } installer) _ = CloseAsync(installer);
            foreach (var notice in watcher.Next(now)) if (Native.GetForegroundWindow() != handle) Notify(notice);
        }
        finally { polling = false; }
    }

    /// <summary>Làm theo hai mục Cửa sổ trong Cài đặt.</summary>
    void Follow(StatusView now)
    {
        tray.Show(keep = now.Tray);
        SetStartup(now.Startup);
    }

    void SetStartup(bool on)
    {
        if (startup == on) return;
        startup = on;
        try { Startup.Set(Places.StartupKey, on ? Environment.ProcessPath : null); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            Notify(new("Chưa đổi được việc mở cùng Windows", $"Windows không cho ghi. Hãy tự thêm trong Settings của Windows, mục Apps, Startup. ({e.Message})", "settings"));
        }
    }

    void ShowNewer(NewVersion? found)
    {
        Newer.Visibility = found is null ? Visibility.Collapsed : Visibility.Visible;
        if (found is null) return;
        NewerText.Text = $"Có bản\n{found.Version}";
        Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(Newer, $"Có bản {found.Version}, mở Cài đặt để cập nhật");
    }

    void OnNewer(object sender, RoutedEventArgs e) => Go("settings");

    void SetDoing(StatusView? now)
    {
        Doing.Text = now switch
        {
            null => "",
            { Render: { } r } => r.Brief,
            { BackingUp: true } => "Đang sao lưu",
            { Speaking: > 0 } => $"Đang đọc giọng, còn {now.Speaking} câu",
            { Drawing: > 0, Comfy: null } => $"Chờ ComfyUI để vẽ {now.Drawing} hình",
            { Drawing: > 0 } => $"Đang vẽ, còn {now.Drawing} hình",
            { Comfy: { } card } => $"Đã nối ComfyUI: {card}",
            _ => "Chưa nối ComfyUI",
        };
        var working = now is { Render: not null } or { Speaking: > 0 } or { BackingUp: true } or { Drawing: > 0, Comfy: not null };
        Worker.Visibility = working ? Visibility.Visible : Visibility.Collapsed;
        Worker.Talking = working;
        tray.Say(working ? Doing.Text : "");
    }

    static void ListenToNotifications()
    {
        // Máy tắt thông báo, hoặc app chạy quyền quản trị, thì app vẫn dùng được, chỉ không báo.
        try
        {
            AppNotificationManager.Default.NotificationInvoked += (_, e) => (Application.Current as App)?.BringToFront(e.Arguments.TryGetValue("tab", out var to) ? to : null);
            AppNotificationManager.Default.Register("Paper Puppet", new Uri(Path.Combine(AppContext.BaseDirectory, "Assets", "icon.png")));
        }
        catch (Exception e) { Debug.WriteLine(e); }
    }

    static void Notify(Notice notice)
    {
        try { AppNotificationManager.Default.Show(new AppNotificationBuilder().AddArgument("tab", notice.Tab).AddText(notice.Title).AddText(notice.Body).BuildNotification()); }
        catch (Exception e) { Debug.WriteLine(e); }
    }

    /// <summary>Hiện cửa sổ lần đầu.</summary>
    internal void Wake()
    {
        Asleep = false;
        if (maximize && AppWindow.Presenter is OverlappedPresenter p) p.Maximize();
        maximize = false;
        Activate();
        if (pageWaits) _ = ShowPageAsync();
        pageWaits = false;
    }

    internal void BringToFront(string? to)
    {
        if (Asleep) Wake();
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized } p) p.Restore();
        AppWindow.Show();
        Native.SetForegroundWindow(handle);
        if (to is not null) Go(to);
    }

    // ---- Cửa sổ

    void PlaceWindow()
    {
        var scale = Native.GetDpiForWindow(handle) / 96.0;
        var screens = DisplayArea.FindAll();
        var areas = new List<Area>();
        // Danh sách này của Windows App SDK không duyệt bằng foreach được.
        for (var i = 0; i < screens.Count; i++)
        {
            var a = screens[i].WorkArea;
            if (screens[i].IsPrimary) areas.Insert(0, new(a.X, a.Y, a.Width, a.Height));
            else areas.Add(new(a.X, a.Y, a.Width, a.Height));
        }
        // Lần đầu: đặt ngoài mọi màn hình để Fit đưa về giữa.
        var place = (WindowMemory.Read(Places.Home) ?? new(int.MinValue / 2, 0, (int)(1360 * scale), (int)(850 * scale), false)).Fit(areas);
        AppWindow.MoveAndResize(new RectInt32(place.X, place.Y, place.Width, place.Height));
        if (AppWindow.Presenter is not OverlappedPresenter presenter) return;
        presenter.PreferredMinimumWidth = (int)(MinWidth * scale);
        presenter.PreferredMinimumHeight = (int)(MinHeight * scale);
        // Phóng to là cửa sổ hiện ra ngay, nên đợi tới lúc được hiện.
        maximize = place.Maximized;
        AppWindow.Changed += (_, e) => { if (e.DidPositionChange || e.DidSizeChange) Remember(); };
        normal = place;
    }

    WindowPlace? normal;

    /// <summary>Giữ kích thước lúc chưa phóng to, để bấm thu lại vẫn về chỗ cũ.</summary>
    void Remember()
    {
        if (Asleep || AppWindow.Presenter is not OverlappedPresenter p || p.State == OverlappedPresenterState.Minimized || normal is null) return;
        normal = p.State == OverlappedPresenterState.Maximized
            ? normal with { Maximized = true }
            : new(AppWindow.Position.X, AppWindow.Position.Y, AppWindow.Size.Width, AppWindow.Size.Height, false);
    }

    void OnClosing(AppWindow sender, AppWindowClosingEventArgs e)
    {
        e.Cancel = true;
        _ = LeaveAsync();
    }

    /// <summary>Bấm X: ẩn xuống khay, hoặc tắt hẳn nếu chủ kênh đã bỏ icon dưới khay.</summary>
    async Task LeaveAsync()
    {
        if (closing || asking || deciding) return;
        // Hỏi lại server: chủ kênh có thể vừa bỏ dấu tick chưa tới hai giây.
        if (server.State == ServerState.Ready && await server.StatusAsync() is { } now) Follow(now);
        // Đang báo lỗi hoặc chưa chọn nơi để dữ liệu thì chẳng có gì để chạy tiếp.
        var stuck = Trouble.Visibility == Visibility.Visible || FirstRun.Visibility == Visibility.Visible;
        if (!keep || !tray.Shown || stuck) { await CloseAsync(null); return; }
        if (normal is not null) WindowMemory.Write(Places.Home, normal);
        browser?.Tell(new { type = "hidden" });
        AppWindow.Hide();
        TellOnce();
    }

    /// <summary>Lần đầu ẩn xuống khay thì nói app đi đâu, để không ai tưởng đã tắt.</summary>
    static void TellOnce()
    {
        var told = Path.Combine(Places.Home, "tray-told");
        if (File.Exists(told)) return;
        try { File.WriteAllText(told, ""); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return; }
        Notify(new("Paper Puppet vẫn đang chạy", "App nằm ở góc đồng hồ. Muốn tắt hẳn: chuột phải vào icon, chọn Thoát. Đổi trong Cài đặt, mục Cửa sổ.", "settings"));
    }

    /// <summary>Có <c>installer</c> thì đóng xong sẽ chạy nó để cập nhật.</summary>
    async Task CloseAsync(string? installer)
    {
        // Đặt cờ trước lần await đầu tiên: bấm X hai lần không được mở hai hộp thoại.
        if (closing) return;
        // Đang có câu hỏi chờ trả lời: chọn Thoát dưới khay thì đưa câu hỏi đó lên.
        if (asking || deciding) { BringToFront(null); return; }
        deciding = true;
        try
        {
            if (server.State == ServerState.Ready && (await server.StatusAsync() ?? status) is { } now)
            {
                Follow(now);
                if (now.Busy && !await AgreeToStopAsync(now)) return;
            }
            if (await HasUnsavedTextAsync() && !await AskAsync("Còn chữ chưa lưu được", "Có ô chữ chưa lưu, vì bản lưu vừa đổi hoặc máy chủ báo lỗi. Đóng app thì chữ đó mất.", "Đóng, bỏ chữ đó", "Quay lại")) return;
        }
        finally { deciding = false; }
        closing = true;
        if (normal is not null) WindowMemory.Write(Places.Home, normal);
        WaitingText.Text = installer is null ? "Đang đóng" : "Đang đóng để cập nhật";
        Show(Waiting);
        clock.Stop();
        tray.Dispose();
        await Task.Run(async () => await server.DisposeAsync());
        try { AppNotificationManager.Default.Unregister(); } catch (Exception x) { Debug.WriteLine(x); }
        if (installer is not null)
        {
            try { Program.HandOver(installer); }
            catch (Exception x) { File.AppendAllText(Places.Log, $"Không chạy được bộ cài: {x.Message}\n"); }
        }
        // Đừng hủy cửa sổ trước: hủy cửa sổ cuối là WinUI tự dọn, gọi Exit sau đó thì app chết ở 0xC0000005.
        Application.Current.Exit();
    }

    /// <summary>Nhờ trang lưu nốt chữ đang gõ. Trang không trả lời thì thôi, vẫn đóng được.</summary>
    async Task<bool> HasUnsavedTextAsync()
    {
        if (browser is null || server.State != ServerState.Ready || Cover.Opacity > 0) return false;
        settled = new(TaskCreationOptions.RunContinuationsAsynchronously);
        browser.Tell(new { type = "closing" });
        return await Task.WhenAny(settled.Task, Task.Delay(4000)) == settled.Task && await settled.Task;
    }

    Task<bool> AgreeToStopAsync(StatusView now) => now switch
    {
        { Render: { } r } => AskAsync($"Đang xuất {r.Title}, được {r.Percent}", r.Waiting > 0 ? $"Đóng app thì bản này và {r.Waiting} video đang chờ bị bỏ, lần sau phải xuất lại từ đầu." : "Đóng app thì bản đang xuất bị bỏ, lần sau phải xuất lại từ đầu.", "Dừng và đóng", "Làm tiếp"),
        { BackingUp: true } => AskAsync("Đang sao lưu", "Đóng app bây giờ thì chưa có bản sao lưu nào được tạo.", "Dừng và đóng", "Làm tiếp"),
        _ => AskAsync($"Đang đọc giọng, còn {now.Speaking} câu", "Đóng app thì các câu còn lại sẽ dừng. Câu đã đọc xong vẫn còn.", "Dừng và đóng", "Làm tiếp"),
    };

    async Task<bool> AskAsync(string title, string text, string yes, string no)
    {
        asking = true;
        try
        {
            // Hộp thoại nằm trong cửa sổ: đang ẩn thì phải hiện ra mới trả lời được.
            if (!AppWindow.IsVisible) BringToFront(null);
            if (!Root.IsLoaded)
            {
                var loaded = new TaskCompletionSource();
                Root.Loaded += (_, _) => loaded.TrySetResult();
                await loaded.Task;
            }
            var dialog = new ContentDialog
            {
                XamlRoot = Root.XamlRoot, Language = Root.Language, RequestedTheme = Root.ActualTheme,
                Title = title, Content = new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap }, PrimaryButtonText = yes, CloseButtonText = no, DefaultButton = ContentDialogButton.Close,
            };
            return await dialog.ShowAsync() == ContentDialogResult.Primary;
        }
        finally { asking = false; }
    }
}
