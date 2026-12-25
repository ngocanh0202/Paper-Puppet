using System.Text.Json;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.Web.WebView2.Core;
using PaperPuppet.Core;
using Windows.System;

namespace PaperPuppet;

/// <summary>Trang duyệt trong app: chỉ mở đúng server của mình, còn lại đưa ra trình duyệt ngoài.</summary>
sealed class Browser(string url, string folder)
{
    /// <summary>Menu chuột phải chỉ giữ các việc với chữ.</summary>
    static readonly string[] Editing = ["undo", "redo", "cut", "copy", "paste", "selectAll"];

    public WebView2 View { get; } = new();
    public event Action<PageMessage>? Said;
    public event Action<string>? Failed;

    public async Task StartAsync()
    {
        await View.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateWithOptionsAsync(null, folder, new CoreWebView2EnvironmentOptions()));
        var core = View.CoreWebView2;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsPinchZoomEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsSwipeNavigationEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        // Chữ chưa lưu đã được trang giữ lại; không để câu hỏi "rời trang?" chặn việc nạp lại sau khi server bật lại.
        core.Settings.AreDefaultScriptDialogsEnabled = false;
        core.ScriptDialogOpening += (_, e) => { if (e.Kind == CoreWebView2ScriptDialogKind.Beforeunload) e.Accept(); };
        core.WebMessageReceived += (_, e) => { if (PageMessage.Parse(url, e.Source, e.WebMessageAsJson) is { } m) Said?.Invoke(m); };
        core.NavigationStarting += (_, e) => { if (!PageMessage.IsOurs(url, e.Uri)) { e.Cancel = true; OpenOutside(e.Uri); } };
        core.NavigationCompleted += (_, e) => { if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Failed?.Invoke($"Không tải được trang ({e.WebErrorStatus})."); };
        core.NewWindowRequested += (_, e) => { e.Handled = true; OpenOutside(e.Uri); };
        core.PermissionRequested += (_, e) =>
        {
            if (!PageMessage.IsOurs(url, e.Uri)) e.State = CoreWebView2PermissionState.Deny;
            else if (e.PermissionKind == CoreWebView2PermissionKind.Microphone) e.State = CoreWebView2PermissionState.Allow;
        };
        core.ContextMenuRequested += (_, e) =>
        {
            if (!e.ContextMenuTarget.IsEditable && !e.ContextMenuTarget.HasSelection) { e.Handled = true; return; }
            for (var i = e.MenuItems.Count - 1; i >= 0; i--) if (!Editing.Contains(e.MenuItems[i].Name)) e.MenuItems.RemoveAt(i);
            if (e.MenuItems.Count == 0) e.Handled = true;
        };
        core.ProcessFailed += (_, e) =>
        {
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited) Failed?.Invoke("Bấm Thử lại để mở lại. Việc đã lưu vẫn còn.");
            else if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) core.Reload();
        };
    }

    public void Open() => View.CoreWebView2.Navigate(url + "/");
    public void Tell(object message) => View.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message));

    /// <summary>Màu nền trước khi trang vẽ xong, để không nháy trắng.</summary>
    public void Paint(ElementTheme theme) =>
        View.DefaultBackgroundColor = theme == ElementTheme.Light ? Windows.UI.Color.FromArgb(255, 0xF7, 0xF6, 0xF4) : Windows.UI.Color.FromArgb(255, 0x1D, 0x20, 0x23);

    /// <summary>Menu và thanh cuộn của WebView2 theo cùng giao diện.</summary>
    public void Prefer(string theme)
    {
        if (View.CoreWebView2 is { } core) core.Profile.PreferredColorScheme = theme switch
        {
            "light" => CoreWebView2PreferredColorScheme.Light, "dark" => CoreWebView2PreferredColorScheme.Dark, _ => CoreWebView2PreferredColorScheme.Auto,
        };
    }

    static void OpenOutside(string address)
    {
        if (Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https") _ = Launcher.LaunchUriAsync(uri);
    }
}
