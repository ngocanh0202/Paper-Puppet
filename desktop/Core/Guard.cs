using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace PaperPuppet.Core;

/// <summary>
/// Bộ cài Inno Setup tự bật RedirectionGuard, và mọi tiến trình nó mở đều bị theo: không đi qua được junction do người dùng tạo.
/// Python mà uv cài nằm sau một junction, nên app do bộ cài mở lên không bật được VieNeu. Khóa này không gỡ được, chỉ mở lại app từ chỗ khác.
/// </summary>
public static unsafe partial class Guard
{
    const int RedirectionTrust = 16;
    const string Once = "PAPER_PUPPET_REOPENED";

    public static bool IsOn(nint process) => GetProcessMitigationPolicy(process, RedirectionTrust, out var flags, sizeof(uint)) != 0 && (flags & 1) != 0;

    /// <summary>Mở lại app với Explorer là cha, giữ nguyên tham số và biến môi trường. Null nếu không cần hoặc không được: cứ chạy tiếp.</summary>
    public static int? Reopen(string exe, IEnumerable<string> arguments)
    {
        // Mở lại rồi mà vẫn bị khóa thì thôi, đừng mở mãi. Xóa dấu ngay: bộ cài chạy từ app này sẽ truyền nó cho bản sau.
        var before = Environment.GetEnvironmentVariable(Once) is not null;
        Environment.SetEnvironmentVariable(Once, null);
        if (before || !IsOn(GetCurrentProcess())) return null;
        _ = GetWindowThreadProcessId(GetShellWindow(), out var explorer);
        if (explorer == 0) return null;
        Environment.SetEnvironmentVariable(Once, "1");
        try { return Start($"\"{exe}\" {string.Join(' ', arguments.Select(a => $"\"{a}\""))}", explorer); }
        catch (Win32Exception e) { Debug.WriteLine(e); return null; }
    }

    static int Start(string command, uint parentId)
    {
        const uint CreateProcess = 0x80, ExtendedStartup = 0x80000;
        const nint ParentProcess = 0x20000;
        var parent = OpenProcess(CreateProcess, 0, parentId);
        if (parent == 0) throw new Win32Exception();
        nint size = 0;
        _ = InitializeProcThreadAttributeList(0, 1, 0, ref size);
        var list = Marshal.AllocHGlobal(size);
        var ready = false;
        try
        {
            ready = InitializeProcThreadAttributeList(list, 1, 0, ref size) != 0;
            if (!ready || UpdateProcThreadAttribute(list, 0, ParentProcess, &parent, sizeof(nint), 0, 0) == 0) throw new Win32Exception();
            var startup = new StartupInfo { Size = sizeof(StartupInfo), Attributes = list };
            ProcessInfo made;
            // Windows ghi vào chuỗi lệnh này nên phải là bản chép riêng.
            fixed (char* line = (command + '\0').ToCharArray())
                if (CreateProcessW(0, line, 0, 0, 0, ExtendedStartup, 0, 0, &startup, &made) == 0) throw new Win32Exception();
            CloseHandle(made.Thread);
            CloseHandle(made.Process);
            return made.ProcessId;
        }
        finally
        {
            if (ready) DeleteProcThreadAttributeList(list);
            Marshal.FreeHGlobal(list);
            CloseHandle(parent);
        }
    }

    /// <summary>STARTUPINFOEXW. Các trường không dùng gộp lại, chỉ giữ đúng chỗ.</summary>
    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfo
    {
        public int Size;
        public nint Reserved, Desktop, Title;
        public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public short Show, ReservedSize;
        public nint ReservedBytes, Input, Output, Error, Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo { public nint Process, Thread; public int ProcessId, ThreadId; }

    [LibraryImport("kernel32.dll")]
    private static partial nint GetCurrentProcess();
    [LibraryImport("kernel32.dll")]
    private static partial int GetProcessMitigationPolicy(nint process, int policy, out uint flags, nint size);
    [LibraryImport("user32.dll")]
    private static partial nint GetShellWindow();
    [LibraryImport("user32.dll")]
    private static partial uint GetWindowThreadProcessId(nint window, out uint process);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    private static partial nint OpenProcess(uint access, int inherit, uint process);
    [LibraryImport("kernel32.dll")]
    private static partial int CloseHandle(nint handle);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    private static partial int InitializeProcThreadAttributeList(nint list, int count, uint flags, ref nint size);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    private static partial int UpdateProcThreadAttribute(nint list, uint flags, nint attribute, void* value, nint size, nint previous, nint returned);
    [LibraryImport("kernel32.dll")]
    private static partial void DeleteProcThreadAttributeList(nint list);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    private static partial int CreateProcessW(nint app, char* command, nint process, nint thread, int inherit, uint flags, nint environment, nint directory, StartupInfo* startup, ProcessInfo* made);
}
