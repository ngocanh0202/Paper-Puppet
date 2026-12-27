using System.Text.Json;

namespace PaperPuppet.Core;

public readonly record struct Area(int X, int Y, int Width, int Height);

public sealed record WindowPlace(int X, int Y, int Width, int Height, bool Maximized)
{
    /// <summary>Đủ thanh tiêu đề còn trên màn hình để nắm kéo được.</summary>
    const int Grip = 120;

    /// <summary>Giữ nguyên nếu còn thấy được; màn hình cũ đã rút thì đưa về giữa màn hình đầu tiên.</summary>
    public WindowPlace Fit(IReadOnlyList<Area> screens)
    {
        if (screens.Count == 0) return this;
        var seen = screens.Any(s => X + Width - Grip >= s.X && X + Grip <= s.X + s.Width && Y >= s.Y && Y + 40 <= s.Y + s.Height);
        var main = screens[0];
        var (w, h) = (Math.Min(Width, screens.Max(s => s.Width)), Math.Min(Height, screens.Max(s => s.Height)));
        return seen ? this with { Width = w, Height = h } : this with { X = main.X + (main.Width - w) / 2, Y = main.Y + (main.Height - h) / 2, Width = w, Height = h };
    }
}

/// <summary>Chỗ của cửa sổ lần trước. Mất file này thì chỉ mất chỗ đặt cửa sổ, nên lỗi được bỏ qua.</summary>
public static class WindowMemory
{
    static string At(string home) => Path.Combine(home, "window.json");

    public static WindowPlace? Read(string home)
    {
        try { return JsonSerializer.Deserialize<WindowPlace>(File.ReadAllText(At(home))) is { Width: > 0, Height: > 0 } p ? p : null; }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }

    public static void Write(string home, WindowPlace place)
    {
        try { File.WriteAllText(At(home), JsonSerializer.Serialize(place)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}

/// <summary>Vỏ chỉ đọc cấu hình, server mới ghi.</summary>
/// <param name="DataDir">Null là lần mở đầu tiên.</param>
/// <param name="Tray">Bấm X thì ẩn xuống khay.</param>
public sealed record ShellSettings(string? DataDir, string Theme, bool Tray = true)
{
    public static ShellSettings Read(string home)
    {
        var file = Path.Combine(home, "settings.json");
        if (!File.Exists(file)) return new(null, "system");
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(file));
            string? Text(string key) => doc.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            return new(Text("dataDir"), PageMessage.Themes.Contains(Text("theme")) ? Text("theme")! : "system",
                !(doc.RootElement.TryGetProperty("tray", out var tray) && tray.ValueKind == JsonValueKind.False));
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException)
        {
            throw new InvalidDataException($"Không đọc được file cấu hình {file}. Sửa lại, hoặc đổi tên nó rồi mở app và chọn lại thư mục dữ liệu", e);
        }
    }
}
