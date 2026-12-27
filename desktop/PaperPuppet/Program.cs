using Microsoft.UI.Dispatching;
using Microsoft.UI.Xaml;
using Microsoft.Windows.AppLifecycle;

namespace PaperPuppet;

public static class Program
{
    static Mutex? running;

    /// <summary>Gọi ngay trước khi thoát. Bộ cài hiện tiến độ, và tự mở lại app khi xong.</summary>
    public static void HandOver(string installer)
    {
        // Còn tên này thì bộ cài tưởng app đang mở.
        running?.Dispose();
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(installer) { UseShellExecute = false, ArgumentList = { "/SILENT", "/NORESTART", "/RELAUNCH=1", $"/LOG={Path.Combine(Path.GetDirectoryName(Places.Log)!, "update.log")}" } })?.Dispose();
    }

    [STAThread]
    static void Main()
    {
        if (Core.Guard.Reopen(Environment.ProcessPath!, Environment.GetCommandLineArgs().Skip(1)) is { } again)
        {
            Native.AllowSetForegroundWindow(again);
            return;
        }
        WinRT.ComWrappersSupport.InitializeComWrappers();
        var mine = AppInstance.FindOrRegisterForKey("paper-puppet:" + Places.Home.ToLowerInvariant());
        if (!mine.IsCurrent)
        {
            // Đang có cửa sổ rồi: nhường quyền hiện lên trước rồi thoát. Không được đợi thẳng trên luồng STA.
            Native.AllowSetForegroundWindow((int)mine.ProcessId);
            var asked = AppInstance.GetCurrent().GetActivatedEventArgs();
            Task.Run(() => mine.RedirectActivationToAsync(asked).AsTask()).Wait(TimeSpan.FromSeconds(5));
            return;
        }
        // Bộ cài nhìn tên này để nhắc đóng app trước khi cài đè.
        running = new Mutex(false, "PaperPuppetApp");
        mine.Activated += (_, _) => (Application.Current as App)?.BringToFront();
        Application.Start(start =>
        {
            SynchronizationContext.SetSynchronizationContext(new DispatcherQueueSynchronizationContext(DispatcherQueue.GetForCurrentThread()));
            _ = new App();
        });
    }
}
