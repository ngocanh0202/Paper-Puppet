using Microsoft.Win32;

namespace PaperPuppet.Core;

/// <summary>Đăng ký để Windows mở app lúc đăng nhập, chỉ cho tài khoản đang dùng.</summary>
public static class Startup
{
    public const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
    /// <summary>Bộ gỡ (installer.iss) xóa đúng tên này.</summary>
    public const string Name = "Paper Puppet";
    /// <summary>Mở sẵn dưới khay, không hiện cửa sổ.</summary>
    public const string Flag = "--tray";

    /// <summary><c>exe</c> null là thôi không tự mở nữa.</summary>
    public static void Set(string key, string? exe)
    {
        using var run = Registry.CurrentUser.CreateSubKey(key);
        if (exe is null) run.DeleteValue(Name, false);
        else if ($"\"{exe}\" {Flag}" is var command && command != run.GetValue(Name) as string) run.SetValue(Name, command);
    }
}
