using System.Text.Json;

namespace Scripta.Launcher;

/// <summary>Where the window was when it last closed, so it reopens there (window.json beside the engine's data).</summary>
internal sealed record WindowPlacement(int X, int Y, int Width, int Height, bool Maximized)
{
    // Of the saved rectangle, this much must be on a screen today, or the window would open out of reach.
    private const int MinimumVisible = 120;

    public static WindowPlacement? Load(string dataDir)
    {
        try
        {
            var saved = JsonSerializer.Deserialize<WindowPlacement>(File.ReadAllText(PathIn(dataDir)));
            return saved is { Width: > 0, Height: > 0 } && saved.IsOnScreen() ? saved : null;
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public static void Save(Form form, string dataDir)
    {
        var bounds = form.WindowState == FormWindowState.Normal ? form.Bounds : form.RestoreBounds;
        var placement = new WindowPlacement(bounds.X, bounds.Y, bounds.Width, bounds.Height,
            form.WindowState == FormWindowState.Maximized);
        try
        {
            Directory.CreateDirectory(dataDir);
            File.WriteAllText(PathIn(dataDir), JsonSerializer.Serialize(placement));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }

    public void ApplyTo(Form form)
    {
        form.StartPosition = FormStartPosition.Manual;
        form.Bounds = new Rectangle(X, Y, Math.Max(Width, form.MinimumSize.Width), Math.Max(Height, form.MinimumSize.Height));
        if (Maximized) form.WindowState = FormWindowState.Maximized;
    }

    private bool IsOnScreen()
    {
        var rect = new Rectangle(X, Y, Width, Height);
        return Screen.AllScreens.Any(screen =>
        {
            var overlap = Rectangle.Intersect(screen.WorkingArea, rect);
            return overlap.Width >= MinimumVisible && overlap.Height >= MinimumVisible;
        });
    }

    private static string PathIn(string dataDir) => Path.Combine(dataDir, "window.json");
}
