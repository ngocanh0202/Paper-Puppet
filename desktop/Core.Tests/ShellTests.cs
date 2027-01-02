using Microsoft.Win32;

namespace PaperPuppet.Core.Tests;

public sealed class StatusWatcherTests
{
    static StatusView View(int drawing = 0, int failed = 0, RenderedVideo? last = null) => new() { Drawing = drawing, Failed = failed, LastRender = last };
    static RenderedVideo Video(string id, string state = "done") => new(id, "Bạch Đằng 938", 765, state);

    [Fact]
    public void Says_nothing_about_what_was_there_before_the_app_opened() => Assert.Empty(new StatusWatcher().Next(View(0, 2, Video("a"))));

    [Fact]
    public void Tells_once_when_a_batch_of_drawings_ends()
    {
        var w = new StatusWatcher();
        w.Next(View(3));
        Assert.Empty(w.Next(View(1)));
        var n = Assert.Single(w.Next(View(0)));
        Assert.Equal("character", n.Tab);
        Assert.Empty(w.Next(View(0)));
    }

    [Fact]
    public void Counts_only_the_failures_of_this_batch()
    {
        var w = new StatusWatcher();
        w.Next(View(3, failed: 5));
        w.Next(View(1, failed: 7));
        Assert.Contains("2 hình bị lỗi", Assert.Single(w.Next(View(0, failed: 7))).Body);
    }

    [Fact]
    public void Says_which_video_is_exporting_and_how_many_wait()
    {
        Assert.Equal("Đang xuất Bạch Đằng, 42%, còn 2 video chờ", new RunningVideo("Video dài", 0.428, "Bạch Đằng", 2).Brief);
        Assert.Equal("Đang xuất Bạch Đằng, 0%", new RunningVideo("Video dài", 0, "Bạch Đằng").Brief);
        Assert.True(new RunningVideo("Video dài", 0, new string('a', 200)).Brief.Length < 64);
    }

    [Fact]
    public void Runs_only_an_installer_from_its_own_folder_and_only_once()
    {
        var home = Directory.CreateTempSubdirectory("pup cài ").FullName;
        var updates = Directory.CreateDirectory(Path.Combine(home, "updates")).FullName;
        string Put(string path) { File.WriteAllText(path, "x"); return path; }
        StatusView Ask(string file, int id) => new() { Update = new("9.9.9", new(file, id)) };
        var good = Put(Path.Combine(updates, "Paper-Puppet-Setup-9.9.9.exe"));
        var gate = new UpdateGate(home);
        Assert.Null(gate.Next(new StatusView { Update = new("9.9.9", null) }));
        Assert.Equal(good, gate.Next(Ask(good, 1)));
        Assert.Null(gate.Next(Ask(good, 1)));
        Assert.Equal(good, gate.Next(Ask(good, 2)));
        Assert.Null(gate.Next(Ask(Put(Path.Combine(home, "Paper-Puppet-Setup-9.9.9.exe")), 3)));
        Assert.Null(gate.Next(Ask(Path.Combine(updates, "..", "Paper-Puppet-Setup-9.9.9.exe"), 4)));
        Assert.Null(gate.Next(Ask(Put(Path.Combine(updates, "khac.exe")), 5)));
        Assert.Null(gate.Next(Ask(Path.Combine(updates, "Paper-Puppet-Setup-9.9.8.exe"), 6)));
    }

    [Fact]
    public void Reads_the_update_the_server_talks_about()
    {
        var view = System.Text.Json.JsonSerializer.Deserialize<StatusView>("""{"app":"paper-puppet","update":{"version":"0.3.0","install":{"file":"D:\\a.exe","id":7}}}""", new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web))!;
        Assert.Equal(new("0.3.0", new(@"D:\a.exe", 7)), view.Update);
    }

    [Fact]
    public void Counts_a_backup_as_work_that_closing_would_lose()
    {
        Assert.True(new StatusView { BackingUp = true }.Busy);
        Assert.False(View(drawing: 3).Busy);
    }

    [Fact]
    public void Tells_once_for_each_exported_video()
    {
        var w = new StatusWatcher();
        w.Next(View());
        var done = Assert.Single(w.Next(View(last: Video("a"))));
        Assert.Equal(("Đã xuất xong", "video"), (done.Title, done.Tab));
        Assert.Contains("Bạch Đằng 938", done.Body);
        Assert.Contains("12:45", done.Body);
        Assert.Empty(w.Next(View(last: Video("a"))));
        Assert.Equal("Xuất video bị lỗi", Assert.Single(w.Next(View(last: Video("b", "failed")))).Title);
    }
}

public sealed class PageMessageTests
{
    const string Ours = "http://127.0.0.1:4310";
    static PageMessage? Parse(string json, string from = Ours + "/") => PageMessage.Parse(Ours, from, json);

    [Fact]
    public void Reads_every_message_the_page_sends()
    {
        Assert.Equal(new PageMessage.Ready("video"), Parse("""{"type":"ready","tab":"video"}"""));
        Assert.Equal(new PageMessage.Tab("settings"), Parse("""{"type":"tab","tab":"settings"}"""));
        Assert.Equal(new PageMessage.Theme("light"), Parse("""{"type":"theme","theme":"light"}"""));
        Assert.Equal(new PageMessage.Pick("1", @"D:\a"), Parse("""{"type":"pick","id":"1","from":"D:\\a"}"""));
        Assert.Equal(new PageMessage.Pick("1", null), Parse("""{"type":"pick","id":"1"}"""));
        Assert.Equal(new PageMessage.Open(@"D:\a"), Parse("""{"type":"open","path":"D:\\a"}"""));
        Assert.Equal(new PageMessage.Settled(true), Parse("""{"type":"settled","unsaved":true}"""));
        Assert.Equal(new PageMessage.Reveal("episodes/a/renders/1.mp4"), Parse("""{"type":"reveal","file":"episodes/a/renders/1.mp4"}"""));
    }

    [Theory]
    [InlineData("http://127.0.0.1:4310.evil.example/")]
    [InlineData("http://127.0.0.1:4311/")]
    [InlineData("https://127.0.0.1:4310/")]
    [InlineData("about:blank")]
    public void Ignores_other_addresses(string from) => Assert.Null(Parse("""{"type":"open","path":"D:\\a"}""", from));

    [Theory]
    [InlineData("không phải json")]
    [InlineData("[]")]
    [InlineData("3")]
    [InlineData("""{"type":"tab","tab":"other"}""")]
    [InlineData("""{"type":"theme","theme":"pink"}""")]
    [InlineData("""{"type":"tab","tab":5}""")]
    [InlineData("""{"type":"open"}""")]
    [InlineData("""{"type":"run","path":"calc.exe"}""")]
    public void Ignores_what_it_does_not_know(string json) => Assert.Null(Parse(json));
}

public sealed class DataFilesTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("pup").FullName;
    public void Dispose() => Directory.Delete(dir, true);

    [Fact]
    public void Finds_only_files_inside_the_data_folder()
    {
        Directory.CreateDirectory(Path.Combine(dir, "data", "episodes"));
        File.WriteAllText(Path.Combine(dir, "data", "episodes", "1.mp4"), "");
        File.WriteAllText(Path.Combine(dir, "secret.txt"), "");
        var data = Path.Combine(dir, "data");
        Assert.Equal(Path.Combine(data, "episodes", "1.mp4"), DataFiles.Find(data, "episodes/1.mp4"));
        Assert.Null(DataFiles.Find(data, "../secret.txt"));
        Assert.Null(DataFiles.Find(data, Path.Combine(dir, "secret.txt")));
        Assert.Null(DataFiles.Find(data, "episodes/2.mp4"));
    }
}

public sealed class MemoryTests : IDisposable
{
    readonly string home = Directory.CreateTempSubdirectory("pup").FullName;
    public void Dispose() => Directory.Delete(home, true);

    [Fact]
    public void Remembers_the_window()
    {
        Assert.Null(WindowMemory.Read(home));
        var place = new WindowPlace(-1200, 40, 1360, 850, true);
        WindowMemory.Write(home, place);
        Assert.Equal(place, WindowMemory.Read(home));
        File.WriteAllText(Path.Combine(home, "window.json"), "{hỏng");
        Assert.Null(WindowMemory.Read(home));
    }

    [Fact]
    public void Brings_back_a_window_left_on_a_screen_that_is_gone()
    {
        Area[] screens = [new(0, 0, 1920, 1040)];
        Assert.Equal(new WindowPlace(100, 50, 1360, 850, false), new WindowPlace(100, 50, 1360, 850, false).Fit(screens));
        var back = new WindowPlace(-1800, 50, 1360, 850, false).Fit(screens);
        Assert.Equal((280, 95), (back.X, back.Y));
        var big = new WindowPlace(0, 0, 3000, 2000, false).Fit(screens);
        Assert.Equal((1920, 1040), (big.Width, big.Height));
    }

    [Fact]
    public void Reads_what_the_server_saved()
    {
        Assert.Equal(new ShellSettings(null, "system"), ShellSettings.Read(home));
        File.WriteAllText(Path.Combine(home, "settings.json"), """{"rev":3,"dataDir":"D:\\Phim","theme":"light","la":1}""");
        Assert.Equal(new ShellSettings(@"D:\Phim", "light", true), ShellSettings.Read(home));
        File.WriteAllText(Path.Combine(home, "settings.json"), """{"dataDir":"D:\\Phim","tray":false}""");
        Assert.False(ShellSettings.Read(home).Tray);
    }

    [Fact]
    public void Does_not_treat_a_broken_settings_file_as_a_first_run()
    {
        File.WriteAllText(Path.Combine(home, "settings.json"), "{hỏng");
        Assert.Throws<InvalidDataException>(() => ShellSettings.Read(home));
    }
}

public sealed class StartupTests : IDisposable
{
    readonly string key = $@"Software\Paper Puppet thử {Guid.NewGuid():N}";
    public void Dispose() => Registry.CurrentUser.DeleteSubKeyTree(key, false);
    string? Saved() { using var k = Registry.CurrentUser.OpenSubKey(key); return k?.GetValue(Startup.Name) as string; }

    [Fact]
    public void Opens_with_windows_only_while_the_owner_wants_it()
    {
        Startup.Set(key, null);
        Assert.Null(Saved());
        Startup.Set(key, @"C:\Có dấu cách\Paper Puppet.exe");
        Assert.Equal("\"C:\\Có dấu cách\\Paper Puppet.exe\" --tray", Saved());
        Startup.Set(key, @"D:\Mới\Paper Puppet.exe");
        Assert.StartsWith("\"D:\\Mới", Saved());
        Startup.Set(key, null);
        Assert.Null(Saved());
    }

    [Fact]
    public void Leaves_other_programs_alone()
    {
        using (var k = Registry.CurrentUser.CreateSubKey(key)) k.SetValue("Khác", "x");
        Startup.Set(key, @"C:\a.exe");
        Startup.Set(key, null);
        using var after = Registry.CurrentUser.OpenSubKey(key)!;
        Assert.Equal(["Khác"], after.GetValueNames());
    }
}
