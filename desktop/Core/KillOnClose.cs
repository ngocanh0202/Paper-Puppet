using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace PaperPuppet.Core;

/// <summary>Nhóm tiến trình mà Windows tắt hết khi app không còn, kể cả khi app bị tắt đột ngột.</summary>
public sealed partial class KillOnClose : IDisposable
{
    const int ExtendedLimits = 9;
    const uint KillWhenClosed = 0x2000;
    readonly SafeFileHandle job = new(CreateJobObjectW(0, 0), true);

    public KillOnClose()
    {
        var limits = new Limits { Flags = KillWhenClosed };
        if (job.IsInvalid || !SetInformationJobObject(job, ExtendedLimits, ref limits, Marshal.SizeOf<Limits>())) throw new Win32Exception();
    }

    /// <summary>Tiến trình đã thoát thì thôi, không phải lỗi.</summary>
    public void Add(Process process)
    {
        try { if (!AssignProcessToJobObject(job, process.Handle) && !process.HasExited) throw new Win32Exception(); }
        catch (InvalidOperationException) { }
    }

    public void Dispose() => job.Dispose();

    [LibraryImport("kernel32.dll", SetLastError = true)]
    private static partial nint CreateJobObjectW(nint security, nint name);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool SetInformationJobObject(SafeFileHandle job, int kind, ref Limits limits, int size);
    [LibraryImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool AssignProcessToJobObject(SafeFileHandle job, nint process);

    /// <summary>JOBOBJECT_EXTENDED_LIMIT_INFORMATION trên máy 64 bit.</summary>
    [StructLayout(LayoutKind.Sequential)]
    struct Limits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public nuint MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcesses;
        public nuint Affinity;
        public uint Priority, Scheduling;
        public ulong Read, Write, Other, ReadBytes, WriteBytes, OtherBytes;
        public nuint ProcessMemory, JobMemory, PeakProcess, PeakJob;
    }
}
