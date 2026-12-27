using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;

namespace PaperPuppet;

/// <summary>Icon ở góc đồng hồ. Bấm để mở cửa sổ, chuột phải để mở menu. Dùng từ luồng giao diện.</summary>
sealed unsafe partial class Tray : IDisposable
{
    const uint Message = 0x8000 + 1, ContextMenu = 0x7B, Select = 0x400, KeySelect = 0x401;
    const uint Add = 0, Modify = 1, Delete = 2, SetVersion = 4;
    static Tray? current;

    readonly nint window, icon;
    /// <summary>Explorer vừa chạy lại: mọi icon dưới khay đã mất, phải đặt lại.</summary>
    readonly uint taskbarCreated = RegisterWindowMessage("TaskbarCreated");
    string tip = "Paper Puppet";

    public event Action? Opened, Quit;
    /// <summary>Icon đang nằm dưới khay thật. Chưa có thì đừng ẩn cửa sổ, vì sẽ không còn chỗ bấm để thoát.</summary>
    public bool Shown { get; private set; }

    public Tray(string iconFile, uint dpi)
    {
        // Cửa sổ riêng, không bao giờ hiện: dùng cửa sổ chính thì bấm chuột phải vào icon sẽ kéo nó lên trước.
        window = CreateWindowEx(0x80, "STATIC", "Paper Puppet", 0x80000000, 0, 0, 0, 0, 0, 0, 0, 0);
        var size = GetSystemMetricsForDpi(49, dpi);
        icon = LoadImage(0, iconFile, 1, size, size, 0x10);
        current = this;
        SetWindowSubclass(window, &OnMessage, 1, 0);
    }

    public void Show(bool on)
    {
        if (on == Shown) return;
        if (on)
        {
            // Lúc vừa đăng nhập, thanh taskbar có thể chưa sẵn sàng. Người gọi sẽ thử lại.
            if (!Send(Add)) return;
            Send(SetVersion);
        }
        else Send(Delete);
        Shown = on;
    }

    public void Say(string doing)
    {
        var next = doing.Length == 0 ? "Paper Puppet" : $"Paper Puppet\n{doing}";
        if (next == tip) return;
        tip = next;
        if (Shown) Send(Modify);
    }

    bool Send(uint what)
    {
        var data = new IconData { Size = (uint)sizeof(IconData), Window = window, Id = 1, Flags = 1 | 2 | 4 | 0x80, Callback = Message, Icon = icon, Version = 4 };
        tip.AsSpan(0, Math.Min(tip.Length, 127)).CopyTo(new Span<char>(data.Tip, 128));
        return ShellNotifyIcon(what, &data) != 0;
    }

    [UnmanagedCallersOnly(CallConvs = [typeof(CallConvStdcall)])]
    static nint OnMessage(nint window, uint message, nuint w, nint l, nuint id, nuint data)
    {
        // Lỗi không được lọt ra ngoài hàm này: Windows gọi thẳng vào đây.
        try { current?.Receive(message, w, l); }
        catch (Exception e) { System.Diagnostics.Debug.WriteLine(e); }
        return DefSubclassProc(window, message, w, l);
    }

    void Receive(uint message, nuint w, nint l)
    {
        if (message == taskbarCreated && Shown) { Shown = false; Show(true); }
        if (message != Message) return;
        switch ((uint)(l & 0xFFFF))
        {
            case Select or KeySelect: Opened?.Invoke(); break;
            case ContextMenu: OpenMenu((short)(w & 0xFFFF), (short)((w >> 16) & 0xFFFF)); break;
        }
    }

    void OpenMenu(int x, int y)
    {
        var menu = CreatePopupMenu();
        AppendMenu(menu, 0, 1, "Mở Paper Puppet");
        AppendMenu(menu, 0x800, 0, null);
        AppendMenu(menu, 0, 2, "Thoát");
        SetMenuDefaultItem(menu, 1, 0);
        // Không đưa lên trước thì bấm ra ngoài menu không đóng.
        Native.SetForegroundWindow(window);
        var picked = TrackPopupMenuEx(menu, 0x100 | 0x2, x, y, window, 0);
        PostMessage(window, 0, 0, 0);
        DestroyMenu(menu);
        if (picked == 1) Opened?.Invoke();
        else if (picked == 2) Quit?.Invoke();
    }

    public void Dispose()
    {
        Show(false);
        current = null;
        DestroyWindow(window);
        DestroyIcon(icon);
    }

    /// <summary>NOTIFYICONDATAW</summary>
    [StructLayout(LayoutKind.Sequential)]
    struct IconData
    {
        public uint Size;
        public nint Window;
        public uint Id, Flags, Callback;
        public nint Icon;
        public fixed char Tip[128];
        public uint State, StateMask;
        public fixed char Info[256];
        public uint Version;
        public fixed char InfoTitle[64];
        public uint InfoFlags;
        public Guid Guid;
        public nint BalloonIcon;
    }

    [LibraryImport("shell32.dll", EntryPoint = "Shell_NotifyIconW")]
    private static partial int ShellNotifyIcon(uint message, IconData* data);
    [LibraryImport("comctl32.dll")]
    private static partial int SetWindowSubclass(nint window, delegate* unmanaged[Stdcall]<nint, uint, nuint, nint, nuint, nuint, nint> receive, nuint id, nuint data);
    [LibraryImport("comctl32.dll")]
    private static partial nint DefSubclassProc(nint window, uint message, nuint w, nint l);
    [LibraryImport("user32.dll", EntryPoint = "RegisterWindowMessageW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial uint RegisterWindowMessage(string name);
    [LibraryImport("user32.dll", EntryPoint = "CreateWindowExW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial nint CreateWindowEx(uint extra, string kind, string name, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint data);
    [LibraryImport("user32.dll")]
    private static partial int DestroyWindow(nint window);
    [LibraryImport("user32.dll")]
    private static partial int GetSystemMetricsForDpi(int what, uint dpi);
    [LibraryImport("user32.dll", EntryPoint = "LoadImageW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial nint LoadImage(nint instance, string file, uint kind, int width, int height, uint flags);
    [LibraryImport("user32.dll")]
    private static partial int DestroyIcon(nint icon);
    [LibraryImport("user32.dll")]
    private static partial nint CreatePopupMenu();
    [LibraryImport("user32.dll", EntryPoint = "AppendMenuW", StringMarshalling = StringMarshalling.Utf16)]
    private static partial int AppendMenu(nint menu, uint flags, nuint id, string? text);
    [LibraryImport("user32.dll")]
    private static partial int SetMenuDefaultItem(nint menu, uint item, uint byPosition);
    [LibraryImport("user32.dll")]
    private static partial int TrackPopupMenuEx(nint menu, uint flags, int x, int y, nint window, nint area);
    [LibraryImport("user32.dll")]
    private static partial int DestroyMenu(nint menu);
    [LibraryImport("user32.dll", EntryPoint = "PostMessageW")]
    private static partial int PostMessage(nint window, uint message, nuint w, nint l);
}
