using Microsoft.UI.Xaml;

namespace PaperPuppet;

public partial class App : Application
{
    MainWindow? window;

    public App() => InitializeComponent();

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        window = new MainWindow(Environment.GetCommandLineArgs().Contains(Core.Startup.Flag));
        if (!window.Asleep) window.Wake();
    }

    /// <summary>App được mở lần nữa, hoặc thông báo được bấm.</summary>
    internal void BringToFront(string? tab = null) => window?.DispatcherQueue.TryEnqueue(() => window.BringToFront(tab));
}
