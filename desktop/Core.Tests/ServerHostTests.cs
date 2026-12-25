using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Runtime.CompilerServices;
using System.Text.Json;

namespace PaperPuppet.Core.Tests;

/// <summary>Bật server Node thật trên thư mục và cổng tạm.</summary>
public sealed class ServerHostTests : IDisposable
{
    static readonly string Repo = Path.GetFullPath(Path.Combine(Here(), "..", ".."));
    static string Here([CallerFilePath] string file = "") => Path.GetDirectoryName(file)!;

    // Tên người dùng Windows có dấu cách và dấu tiếng Việt là chuyện thường.
    readonly string home = Path.Combine(Path.GetTempPath(), "pup thử Đặng " + Guid.NewGuid().ToString("N")[..8]);
    readonly int port = FreePort();
    string Data => Path.Combine(home, "dữ liệu");
    string Log => Path.Combine(home, "logs", "server.log");

    public ServerHostTests() => Directory.CreateDirectory(home);
    public void Dispose() { try { Directory.Delete(home, true); } catch (IOException) { } }

    static int FreePort()
    {
        using var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        return ((IPEndPoint)l.LocalEndpoint).Port;
    }

    ServerOptions Real(string? data) => new()
    {
        Node = "node", Arguments = ["--import", "tsx", "src/server/main.ts"], Directory = Repo, LogFile = Log, Port = port,
        Environment = { ["PAPER_PUPPET_HOME"] = home, ["PAPER_PUPPET_DATA"] = data, ["PAPER_PUPPET_PORT"] = port.ToString() },
    };
    ServerOptions Script(string js, TimeSpan? start = null) => new()
    {
        Node = "node", Arguments = ["-e", js], Directory = home, LogFile = Log, Port = port, StartTimeout = start ?? TimeSpan.FromSeconds(20), StopTimeout = TimeSpan.FromSeconds(2),
    };
    /// <summary>Server giả: trả lời đúng như server thật rồi làm theo `then`.</summary>
    string Fake(string then) => $$"""
        require('http').createServer((q, r) => r.end(JSON.stringify({ app: 'paper-puppet', version: '1', dataDir: 'x', theme: 'dark' })))
          .listen({{port}}, '127.0.0.1', () => { console.log('Paper Puppet đang chạy tại http://127.0.0.1:{{port}}.'); {{then}} })
        """;

    [Fact]
    public async Task Starts_serves_and_stops_the_real_server_in_a_folder_with_accents()
    {
        await using var host = new ServerHost(Real(Data));
        await host.StartAsync();
        Assert.Equal(ServerState.Ready, host.State);
        var status = await host.StatusAsync();
        Assert.Equal(Path.GetFullPath(Data), status!.DataDir);
        var id = host.ProcessId!.Value;
        await host.StopAsync();
        Assert.Equal(ServerState.Stopped, host.State);
        Assert.Throws<ArgumentException>(() => Process.GetProcessById(id));
        Assert.Contains("đang chạy tại", File.ReadAllText(Log));
        Assert.Equal(0, host.LastExitCode);
        // Lần sau không cần nói lại chỗ để dữ liệu.
        Assert.Equal(Path.GetFullPath(Data), Path.GetFullPath(ShellSettings.Read(home).DataDir!));
    }

    [Fact]
    public async Task Reports_a_missing_data_folder_and_does_not_create_it()
    {
        var gone = Path.Combine(home, "ổ rời");
        File.WriteAllText(Path.Combine(home, "settings.json"), JsonSerializer.Serialize(new { dataDir = gone }));
        await using var host = new ServerHost(Real(null));
        await host.StartAsync();
        Assert.Equal(ServerState.Failed, host.State);
        Assert.Equal(FailureKind.DataFolder, host.Failure!.Kind);
        Assert.Contains(gone, host.Failure.Message);
        Assert.False(Directory.Exists(gone));
    }

    [Fact]
    public async Task Says_the_port_is_taken_and_leaves_the_other_program_alone()
    {
        // Chương trình kia cũng là Paper Puppet, trả lời y hệt: không được nhận nhầm là server của mình.
        await using var other = new ServerHost(Script(Fake("")));
        await other.StartAsync();
        await using var host = new ServerHost(Real(Data));
        await host.StartAsync();
        Assert.Equal(FailureKind.PortBusy, host.Failure!.Kind);
        Assert.Equal(ServerState.Ready, other.State);
        Assert.NotNull(await other.StatusAsync());
    }

    [Fact]
    public async Task Restarts_when_the_server_asks_for_it()
    {
        var mark = Path.Combine(home, "mark").Replace('\\', '/');
        await using var host = new ServerHost(Script(Fake($"if (!require('fs').existsSync('{mark}')) {{ require('fs').writeFileSync('{mark}', ''); setTimeout(() => process.exit(75), 300) }}")));
        var states = Record(host);
        await host.StartAsync();
        var first = host.ProcessId;
        await Until(() => host.State == ServerState.Ready && host.ProcessId != first);
        Assert.Contains(ServerState.Starting, states);
        Assert.DoesNotContain(ServerState.Failed, states);
    }

    [Fact]
    public async Task Restarts_once_after_a_crash_then_gives_up()
    {
        await using var host = new ServerHost(Script(Fake("setTimeout(() => { console.error('hỏng thật rồi'); process.exit(3) }, 300)")));
        var states = Record(host);
        await host.StartAsync();
        await Until(() => host.State == ServerState.Failed);
        Assert.Equal(2, states.Count(s => s == ServerState.Ready));
        Assert.Equal(FailureKind.Crashed, host.Failure!.Kind);
        Assert.Contains("hỏng thật rồi", host.Failure.Message);
    }

    [Fact]
    public async Task Gives_up_when_the_server_never_answers()
    {
        await using var host = new ServerHost(Script("setInterval(() => {}, 1000)", TimeSpan.FromSeconds(1)));
        await host.StartAsync();
        Assert.Equal(FailureKind.Timeout, host.Failure!.Kind);
        Assert.Null(host.ProcessId);
    }

    [Fact]
    public async Task Kills_a_server_that_ignores_the_request_to_stop()
    {
        await using var host = new ServerHost(Script(Fake("setInterval(() => {}, 1000)")));
        await host.StartAsync();
        var id = host.ProcessId!.Value;
        await host.StopAsync();
        Assert.Equal(ServerState.Stopped, host.State);
        Assert.Throws<ArgumentException>(() => Process.GetProcessById(id));
    }

    [Fact]
    public async Task Can_be_closed_while_it_is_still_starting()
    {
        await using var host = new ServerHost(Script("setInterval(() => {}, 1000)", TimeSpan.FromSeconds(60)));
        var starting = host.StartAsync();
        await Until(() => host.ProcessId is not null);
        var id = host.ProcessId!.Value;
        await host.StopAsync().WaitAsync(TimeSpan.FromSeconds(6), TestContext.Current.CancellationToken);
        await starting;
        Assert.Equal(ServerState.Stopped, host.State);
        Assert.Throws<ArgumentException>(() => Process.GetProcessById(id));
    }

    [Fact]
    public async Task Says_what_is_missing_when_node_is_not_there()
    {
        await using var host = new ServerHost(new ServerOptions { Node = Path.Combine(home, "khong-co.exe"), Arguments = [], Directory = home, LogFile = Log, Port = port });
        await host.StartAsync();
        Assert.Equal(FailureKind.Crashed, host.Failure!.Kind);
        Assert.Contains("cài lại", host.Failure.Message);
    }

    [Fact]
    public async Task Children_die_with_the_job()
    {
        using var child = Process.Start(new ProcessStartInfo("node", ["-e", "setInterval(() => {}, 1000)"]) { UseShellExecute = false, CreateNoWindow = true })!;
        using (var job = new KillOnClose()) job.Add(child);
        await child.WaitForExitAsync(TestContext.Current.CancellationToken).WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken);
        Assert.True(child.HasExited);
    }

    static List<ServerState> Record(ServerHost host)
    {
        var states = new List<ServerState>();
        host.Changed += () => { lock (states) states.Add(host.State); };
        return states;
    }
    static async Task Until(Func<bool> done)
    {
        for (var i = 0; i < 200; i++) { if (done()) return; await Task.Delay(100, TestContext.Current.CancellationToken); }
        Assert.Fail("đợi mãi không xong");
    }
}
