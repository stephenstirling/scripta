namespace Scripta.Launcher;

/// <summary>Files Windows asked Scripta to open: to view (double-click, Open with) or to combine (the right-click verb).</summary>
internal sealed record FileRequest(bool Combine, string[] Paths)
{
    public const string CombineSwitch = "--combine";

    /// <summary>The files named on a command line that exist; switches and missing files are left out.</summary>
    public static FileRequest? FromArgs(string[] args)
    {
        var paths = args
            .Where(a => !a.StartsWith("--", StringComparison.Ordinal))
            .Select(FullPathOrNull)
            .OfType<string>()
            .Where(File.Exists)
            .ToArray();
        return paths.Length == 0 ? null : new FileRequest(args.Contains(CombineSwitch), paths);
    }

    private static string? FullPathOrNull(string path)
    {
        try { return Path.GetFullPath(path); }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { return null; }
    }
}
