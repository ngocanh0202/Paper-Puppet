using System.Text.Json;

namespace PaperPuppet.Core;

/// <summary>Tin trang gửi cho vỏ, khớp với ToShell trong src/web/shell.ts.</summary>
public abstract record PageMessage
{
    public sealed record Ready(string Name) : PageMessage;
    public sealed record Tab(string Name) : PageMessage;
    public sealed record Theme(string Name) : PageMessage;
    public sealed record Pick(string Id, string? From) : PageMessage;
    public sealed record Open(string Path) : PageMessage;
    public sealed record Reveal(string File) : PageMessage;
    /// <summary>Trang đã lưu nốt chữ đang gõ. <c>Unsaved</c>: vẫn còn chữ không lưu được.</summary>
    public sealed record Settled(bool Unsaved) : PageMessage;

    public static readonly string[] Tabs = ["studio", "script", "style", "character", "library", "video", "settings"];
    public static readonly string[] Themes = ["system", "light", "dark"];

    /// <summary>Null nếu tin không tới từ trang của Paper Puppet, hoặc không hiểu được.</summary>
    public static PageMessage? Parse(string origin, string from, string json)
    {
        if (!IsOurs(origin, from)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return null;
            string? Text(string key) => doc.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            string? OneOf(string key, string[] known) => known.Contains(Text(key)) ? Text(key) : null;
            return Text("type") switch
            {
                "ready" when OneOf("tab", Tabs) is { } t => new Ready(t),
                "tab" when OneOf("tab", Tabs) is { } t => new Tab(t),
                "theme" when OneOf("theme", Themes) is { } t => new Theme(t),
                "pick" when Text("id") is { } id => new Pick(id, Text("from")),
                "open" when Text("path") is { } p => new Open(p),
                "reveal" when Text("file") is { } f => new Reveal(f),
                "settled" => new Settled(doc.RootElement.TryGetProperty("unsaved", out var u) && u.ValueKind == JsonValueKind.True),
                _ => null,
            };
        }
        catch (JsonException) { return null; }
    }

    public static bool IsOurs(string origin, string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var a) && Uri.TryCreate(origin, UriKind.Absolute, out var o)
        && a.Scheme == o.Scheme && a.Host == o.Host && a.Port == o.Port;
}

public static class DataFiles
{
    /// <summary>Đường dẫn thật của một file trong kho. Null nếu không có, hoặc nằm ngoài kho.</summary>
    public static string? Find(string dataDir, string file)
    {
        if (dataDir.Length == 0 || Path.IsPathRooted(file)) return null;
        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(dataDir)) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, file));
        return path.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(path) ? path : null;
    }
}
