using Microsoft.UI.Xaml.Controls;
using Windows.UI.ViewManagement;

namespace PaperPuppet;

/// <summary>Con rối trong icon. Mấp máy miệng khi app đang bận.</summary>
public sealed partial class Puppet : UserControl
{
    static readonly UISettings Windows = new();
    bool talking;

    public Puppet() => InitializeComponent();

    /// <summary>Windows đang bật Animation effects.</summary>
    public static bool Moves => Windows.AnimationsEnabled;

    public bool Talking
    {
        get => talking;
        set
        {
            if (talking == value) return;
            talking = value;
            if (value && Moves) Talk.Begin();
            else Talk.Stop();
        }
    }
}
