using System.Diagnostics;

namespace Scripta.Launcher;

/// <summary>
/// <c>--measure-open &lt;file&gt;</c>: times one real start, from the process starting to the window showing, the home
/// screen being drawn and the engine answering, and writes the times to the file. The window opens off-screen, never
/// takes focus and has no taskbar button, so a measurement leaves the desktop as it was; it takes no files and doesn't
/// touch the saved window position or the single-instance claim. Point LOCALAPPDATA at a scratch folder to keep it
/// away from the user's settings and files.
/// </summary>
internal sealed class OpenTimer
{
    /// <summary>An element only the home screen draws (LandingPage.tsx).</summary>
    public const string HomeSelector = ".landing-actions-enter";

    private static readonly TimeSpan GiveUp = TimeSpan.FromMinutes(3);

    private readonly string _resultFile;
    private readonly DateTime _processStart = Process.GetCurrentProcess().StartTime;
    private readonly List<(string Name, TimeSpan At)> _marks = new();

    public OpenTimer(string resultFile) => _resultFile = resultFile;

    public static Point OffScreen => new(-32000, -32000);

    public bool Has(string name) => _marks.Exists(m => m.Name == name);

    public void Mark(string name)
    {
        if (!Has(name)) _marks.Add((name, DateTime.Now - _processStart));
    }

    public bool TimedOut => DateTime.Now - _processStart > GiveUp;

    public void Write(string? failure = null)
    {
        var lines = _marks.Select(m => $"{m.Name} {m.At.TotalSeconds:0.00} s").ToList();
        if (failure is not null) lines.Add($"FAILED {failure}");
        File.WriteAllLines(_resultFile, lines);
    }
}
