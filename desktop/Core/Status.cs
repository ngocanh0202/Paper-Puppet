using System.Text.Json;

namespace PaperPuppet.Core;

public sealed record RenderedVideo(string Id, string Title, double Seconds, string State);
/// <summary><c>Waiting</c>: còn mấy video chờ sau video này.</summary>
public sealed record RunningVideo(string Title, double Progress, string Episode = "", int Waiting = 0)
{
    public string Percent => $"{Math.Floor(Progress * 100)}%";
    /// <summary>Một dòng ở góc cửa sổ và ở icon dưới khay. Tên tập dài thì cắt bớt cho vừa.</summary>
    public string Brief
    {
        get
        {
            var name = Episode.Length > 40 ? Episode[..39].TrimEnd() + "…" : Episode;
            return $"Đang xuất {(name == "" ? Title : name)}, {Percent}{(Waiting > 0 ? $", còn {Waiting} video chờ" : "")}";
        }
    }
}
/// <summary>Bộ cài đã tải và đúng mã. Mỗi lần nhờ cài một <c>Id</c> mới.</summary>
public sealed record ReadyInstaller(string File, int Id);
public sealed record NewVersion(string Version, ReadyInstaller? Install);

/// <summary>Câu trả lời của <c>/api/status</c>, khớp với StatusView trong src/shared/settings.ts.</summary>
public sealed record StatusView
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string App { get; init; } = "";
    public string Version { get; init; } = "";
    public string DataDir { get; init; } = "";
    public string Theme { get; init; } = "system";
    /// <summary>Bấm X thì ẩn xuống khay.</summary>
    public bool Tray { get; init; } = true;
    /// <summary>Tự mở khi đăng nhập Windows.</summary>
    public bool Startup { get; init; }
    /// <summary>Tên card khi ComfyUI đang nối.</summary>
    public string? Comfy { get; init; }
    public int Drawing { get; init; }
    public int Failed { get; init; }
    public int Speaking { get; init; }
    public RunningVideo? Render { get; init; }
    public bool BackingUp { get; init; }
    public NewVersion? Update { get; init; }
    public RenderedVideo? LastRender { get; init; }

    /// <summary>Việc sẽ mất nếu đóng app: xuất video, đọc giọng và sao lưu không tự chạy lại. Vẽ thì có.</summary>
    public bool Busy => Render is not null || Speaking > 0 || BackingUp;
}

/// <summary>Một thông báo Windows. Bấm vào thì mở màn <c>Tab</c>.</summary>
public sealed record Notice(string Title, string Body, string Tab);

/// <summary>Nhận lời nhờ cài bản mới, mỗi lời một lần, và chỉ với bộ cài nằm đúng thư mục tải của app.</summary>
public sealed class UpdateGate(string home)
{
    int done;

    public string? Next(StatusView now)
    {
        if (now.Update?.Install is not { } wanted || wanted.Id == done) return null;
        done = wanted.Id;
        var expected = Path.Combine(Path.GetFullPath(home), "updates", $"Paper-Puppet-Setup-{now.Update.Version}.exe");
        // GetFullPath cả hai bên: thư mục tên dài có thể được viết kiểu ngắn, như NGUYEN~1.
        return string.Equals(Path.GetFullPath(wanted.File), expected, StringComparison.OrdinalIgnoreCase) && File.Exists(expected) ? expected : null;
    }
}

/// <summary>So trạng thái lần này với lần trước để biết việc gì vừa xong.</summary>
public sealed class StatusWatcher
{
    StatusView? last;
    int failedBefore;

    public IReadOnlyList<Notice> Next(StatusView now)
    {
        var before = last;
        last = now;
        if (before is null || (before.Drawing == 0 && now.Drawing > 0)) failedBefore = (before ?? now).Failed;
        if (before is null) return [];
        var notices = new List<Notice>();
        if (before.Drawing > 0 && now.Drawing == 0)
        {
            var failed = now.Failed - failedBefore;
            notices.Add(new("Đã vẽ xong", failed > 0 ? $"{failed} hình bị lỗi. Mở Paper Puppet để xem." : "Hình mới đang chờ bạn xem.", "character"));
        }
        if (now.LastRender is { } video && video.Id != before.LastRender?.Id)
        {
            var length = TimeSpan.FromSeconds(Math.Round(video.Seconds));
            notices.Add(video.State == "done"
                ? new("Đã xuất xong", $"{video.Title}, dài {(int)length.TotalMinutes}:{length.Seconds:00}", "video")
                : new("Xuất video bị lỗi", $"{video.Title}. Mở Paper Puppet để xem lý do.", "video"));
        }
        return notices;
    }
}
