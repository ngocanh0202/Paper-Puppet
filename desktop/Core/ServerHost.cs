using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace PaperPuppet.Core;

public enum ServerState { Stopped, Starting, Ready, Failed }
public enum FailureKind { DataFolder, PortBusy, Timeout, Crashed }
public sealed record ServerFailure(FailureKind Kind, string Message);

public sealed class ServerOptions
{
    public required string Node { get; init; }
    public required string[] Arguments { get; init; }
    public required string Directory { get; init; }
    public required string LogFile { get; init; }
    public int Port { get; init; } = 4310;
    /// <summary>Null là bỏ biến đó khỏi tiến trình con.</summary>
    public Dictionary<string, string?> Environment { get; } = [];
    /// <summary>Lần đầu sau khi cài, Windows quét virus từng file nên có thể mất hơn nửa phút. Các lần sau khoảng 1 giây.</summary>
    public TimeSpan StartTimeout { get; init; } = TimeSpan.FromSeconds(90);
    public TimeSpan StopTimeout { get; init; } = TimeSpan.FromSeconds(15);
}

/// <summary>Bật, theo dõi, bật lại và dừng server Node. <see cref="Changed"/> có thể tới từ luồng bất kỳ.</summary>
public sealed class ServerHost(ServerOptions options) : IAsyncDisposable
{
    /// <summary>Mã thoát trong src/server/main.ts.</summary>
    const int Restart = 75, DataFolder = 76, PortBusy = 77;
    /// <summary>Chạy yên lâu hơn mức này rồi mới chết thì tính là lần chết đầu.</summary>
    static readonly TimeSpan Steady = TimeSpan.FromMinutes(10);
    const long MaxLog = 2_000_000;

    readonly KillOnClose job = new();
    readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(5) };
    readonly SemaphoreSlim gate = new(1, 1);
    readonly Lock logLock = new();
    Run? current;
    bool stopping, crashed;
    TaskCompletionSource stopAsked = new();

    public string Url { get; } = $"http://127.0.0.1:{options.Port}";
    public ServerState State { get; private set; }
    public ServerFailure? Failure { get; private set; }
    public int? LastExitCode { get; private set; }
    public int? ProcessId => current?.Process.Id;
    public event Action? Changed;

    sealed class Run(Process process)
    {
        public Process Process { get; } = process;
        public TaskCompletionSource Listening { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Queue<string> Errors { get; } = [];
        public Task Exited { get; set; } = Task.CompletedTask;
        public long Since { get; } = Stopwatch.GetTimestamp();
    }

    public async Task StartAsync()
    {
        await gate.WaitAsync();
        try
        {
            if (State is ServerState.Starting or ServerState.Ready) return;
            stopping = crashed = false;
            stopAsked = new(TaskCreationOptions.RunContinuationsAsynchronously);
            await LaunchAsync();
        }
        finally { gate.Release(); }
    }

    /// <summary>Báo server dừng cho gọn; quá giờ thì tắt hẳn.</summary>
    public async Task StopAsync()
    {
        stopping = true;
        stopAsked.TrySetResult();
        if (current is { } early) CloseInput(early);
        await gate.WaitAsync();
        try
        {
            if (current is { } run)
            {
                CloseInput(run);
                await EndAsync(run, options.StopTimeout);
            }
            Set(ServerState.Stopped);
        }
        finally { gate.Release(); }
    }

    public async Task<StatusView?> StatusAsync()
    {
        try { return await http.GetFromJsonAsync<StatusView>(Url + "/api/status", StatusView.Json) is { App: "paper-puppet" } s ? s : null; }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException) { return null; }
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        job.Dispose();
        http.Dispose();
    }

    async Task LaunchAsync()
    {
        while (true)
        {
            Set(ServerState.Starting);
            Run run;
            try { run = Spawn(); }
            catch (Exception e) when (e is Win32Exception or IOException or UnauthorizedAccessException)
            {
                Set(ServerState.Failed, new(FailureKind.Crashed, $"Không bật được phần lõi của app ({e.Message}). Hãy cài lại Paper Puppet."));
                return;
            }
            current = run;
            // Chỉ tin lời của chính tiến trình này: cổng có thể đang do một Paper Puppet khác giữ và trả lời y hệt.
            await Task.WhenAny(run.Listening.Task, run.Exited, stopAsked.Task, Task.Delay(options.StartTimeout));
            if (stopping)
            {
                // Chưa phục vụ ai nên không có gì để mất, khỏi chờ lâu.
                await EndAsync(run, TimeSpan.FromSeconds(1));
                Set(ServerState.Stopped);
                return;
            }
            if (run.Exited.IsCompleted)
            {
                current = null;
                if (LastExitCode == Restart) continue;
                Fail(run);
                return;
            }
            if (!run.Listening.Task.IsCompleted)
            {
                await EndAsync(run, TimeSpan.Zero);
                Set(ServerState.Failed, new(FailureKind.Timeout, $"Đợi {options.StartTimeout.TotalSeconds:0} giây mà app chưa khởi động xong."));
                return;
            }
            Set(ServerState.Ready);
            _ = WatchAsync(run);
            return;
        }
    }

    async Task WatchAsync(Run run)
    {
        await run.Exited;
        await gate.WaitAsync();
        try
        {
            if (current != run) return;
            current = null;
            if (stopping) return;
            if (LastExitCode != Restart)
            {
                if (Stopwatch.GetElapsedTime(run.Since) > Steady) crashed = false;
                if (crashed || LastExitCode is DataFolder or PortBusy) { Fail(run); return; }
                crashed = true;
            }
            await LaunchAsync();
        }
        finally { gate.Release(); }
    }

    void Fail(Run run)
    {
        string said;
        lock (run.Errors) said = string.Join('\n', run.Errors);
        Set(ServerState.Failed, LastExitCode switch
        {
            DataFolder => new(FailureKind.DataFolder, said),
            PortBusy => new(FailureKind.PortBusy, "Một Paper Puppet khác đang chạy, có thể là cửa sổ lệnh npm start. Đóng nó lại rồi bấm Thử lại."),
            _ => new(FailureKind.Crashed, said.Length > 0 ? said : $"Phần lõi của app dừng đột ngột (mã {LastExitCode})."),
        });
    }

    Run Spawn()
    {
        var info = new ProcessStartInfo(options.Node, options.Arguments)
        {
            WorkingDirectory = options.Directory, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var (key, value) in options.Environment)
        {
            if (value is null) info.Environment.Remove(key);
            else info.Environment[key] = value;
        }
        Directory.CreateDirectory(Path.GetDirectoryName(options.LogFile)!);
        if (File.Exists(options.LogFile) && new FileInfo(options.LogFile).Length > MaxLog) File.Move(options.LogFile, options.LogFile + ".old", true);
        Log($"--- Bật server {DateTime.Now:yyyy-MM-dd HH:mm:ss}");
        var process = Process.Start(info)!;
        job.Add(process);
        var run = new Run(process);
        var output = ReadAsync(process.StandardOutput, line => { if (line.Contains("đang chạy tại " + Url)) run.Listening.TrySetResult(); });
        var errors = ReadAsync(process.StandardError, line =>
        {
            lock (run.Errors)
            {
                run.Errors.Enqueue(line);
                if (run.Errors.Count > 12) run.Errors.Dequeue();
            }
        });
        run.Exited = ExitAsync();
        return run;

        async Task ExitAsync()
        {
            await process.WaitForExitAsync();
            // Tiến trình cháu có thể còn giữ đường ống, nên không đợi mãi.
            await Task.WhenAny(Task.WhenAll(output, errors), Task.Delay(1000));
            LastExitCode = process.ExitCode;
            Log($"--- Server dừng, mã {process.ExitCode}");
        }
    }

    async Task ReadAsync(StreamReader from, Action<string> each)
    {
        try
        {
            while (await from.ReadLineAsync() is { } line)
            {
                Log(line);
                each(line);
            }
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { }
    }

    void Log(string line)
    {
        try { lock (logLock) File.AppendAllText(options.LogFile, line + "\n"); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    static void CloseInput(Run run)
    {
        try { run.Process.StandardInput.Close(); }
        catch (Exception e) when (e is IOException or InvalidOperationException) { }
    }

    async Task EndAsync(Run run, TimeSpan patience)
    {
        if (await Task.WhenAny(run.Exited, Task.Delay(patience)) != run.Exited)
        {
            try { run.Process.Kill(true); }
            catch (Exception e) when (e is InvalidOperationException or Win32Exception) { }
            await run.Exited;
        }
        if (current == run) current = null;
    }

    void Set(ServerState state, ServerFailure? failure = null)
    {
        (State, Failure) = (state, failure);
        Changed?.Invoke();
    }
}
