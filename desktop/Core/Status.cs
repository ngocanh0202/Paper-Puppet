using System.Text.Json;

namespace PaperPuppet.Core;

public sealed record RenderedVideo(string Id, string Title, double Seconds, string State);
public sealed record RunningVideo(string Title, double Progress);

/// <summary>Câu trả lời của <c>/api/status</c>, khớp với StatusView trong src/shared/settings.ts.</summary>
public sealed record StatusView
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public string App { get; init; } = "";
    public string Version { get; init; } = "";
    public string DataDir { get; init; } = "";
    public string Theme { get; init; } = "system";
    /// <summary>Tên card khi ComfyUI đang nối.</summary>
    public string? Comfy { get; init; }
    public int Drawing { get; init; }
    public int Failed { get; init; }
    public int Speaking { get; init; }
    public RunningVideo? Render { get; init; }
    public bool BackingUp { get; init; }
    public RenderedVideo? LastRender { get; init; }

    /// <summary>Việc sẽ mất nếu đóng app: xuất video, đọc giọng và sao lưu không tự chạy lại. Vẽ thì có.</summary>
    public bool Busy => Render is not null || Speaking > 0 || BackingUp;
}

/// <summary>Một thông báo Windows. Bấm vào thì mở màn <c>Tab</c>.</summary>
public sealed record Notice(string Title, string Body, string Tab);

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
