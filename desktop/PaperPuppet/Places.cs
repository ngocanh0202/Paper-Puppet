using PaperPuppet.Core;

namespace PaperPuppet;

/// <summary>Nơi app để đồ. Không có gì được ghi vào thư mục cài đặt.</summary>
static class Places
{
    static string? Env(string name) => Environment.GetEnvironmentVariable(name) is { Length: > 0 } v ? v : null;
    static string User(params string[] parts) => Path.Combine([Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Paper Puppet", .. parts]);

    /// <summary>Cấu hình, nhật ký, bộ nhớ của WebView2. Biến môi trường chỉ để chạy thử tách khỏi app đang dùng.</summary>
    public static string Home { get; } = Env("PAPER_PUPPET_HOME") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Paper Puppet");
    public static string Log { get; } = Path.Combine(Home, "logs", "server.log");
    public static string NewData { get; } = User("data");
    static readonly bool Trial = (Env("PAPER_PUPPET_HOME") ?? Env("PAPER_PUPPET_SERVER")) is not null;
    /// <summary>Bản chạy thử không được đụng danh sách mở cùng Windows của app đang dùng.</summary>
    public static string StartupKey { get; } = Trial ? @"Software\Paper Puppet thử" : Startup.Key;
    static string Results { get; } = Env("PAPER_PUPPET_RESULTS") ?? User("results");

    public static ServerOptions Server()
    {
        // Người viết code trỏ biến này tới repo để chạy vỏ mà không cần đóng gói.
        var dev = Env("PAPER_PUPPET_SERVER");
        var directory = dev ?? Path.Combine(AppContext.BaseDirectory, "server");
        return new ServerOptions
        {
            Node = dev is null ? Path.Combine(directory, "node.exe") : "node",
            Arguments = ["--import", "tsx", "src/server/main.ts"],
            Directory = directory,
            LogFile = Log,
            Port = int.TryParse(Env("PAPER_PUPPET_PORT"), out var port) ? port : 4310,
            Environment =
            {
                ["PAPER_PUPPET_HOME"] = Home,
                ["PAPER_PUPPET_RESULTS"] = Results,
                // Biến của bản mã nguồn trên cùng máy không được đổi chỗ dữ liệu của app.
                ["PAPER_PUPPET_DATA"] = null,
                ["NODE_OPTIONS"] = null,
            },
        };
    }
}
