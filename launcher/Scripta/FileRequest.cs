namespace Scripta.Launcher;

/// <summary>
/// What Windows asked Scripta to do: open files (double-click, Open with), act on them (the right-click verbs), or
/// one of the jump list's tasks, which name no file.
/// </summary>
/// <param name="Action">One of <see cref="Actions"/>; the page handles each (useOpenFilesFromHost.ts).</param>
internal sealed record FileRequest(string Action, string[] Paths)
{
    public const string Open = "open";
    public const string Scan = "scan";
    public const string Browse = "browse";

    /// <summary>Every action, each the command-line switch <c>--&lt;action&gt;</c>. Must match the installer's verbs.</summary>
    public static readonly string[] Actions = { Open, "combine", "convert", "compress", "ocr", Scan, Browse };

    /// <summary>Actions that work on files; a request for one with no file that exists is dropped.</summary>
    public bool NeedsFiles => Action is not (Scan or Browse);

    /// <summary>
    /// The request a command line makes, or null for a plain start. Only files that exist count, and an unknown
    /// switch is ignored, so a stray argument can't make Scripta act.
    /// </summary>
    public static FileRequest? FromArgs(string[] args)
    {
        var action = Actions.FirstOrDefault(a => a != Open && args.Contains("--" + a)) ?? Open;
        return Checked(action, args.Where(a => !a.StartsWith("--", StringComparison.Ordinal)));
    }

    /// <summary>The same rules for a request that arrived from another Scripta process.</summary>
    public static FileRequest? Checked(string? action, IEnumerable<string>? paths)
    {
        if (action is null || !Actions.Contains(action)) return null;
        var existing = (paths ?? Array.Empty<string>())
            .Select(FullPathOrNull)
            .OfType<string>()
            .Where(File.Exists)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        var request = new FileRequest(action, existing);
        if (request.NeedsFiles) return existing.Length == 0 ? null : request;
        return request with { Paths = Array.Empty<string>() };
    }

    private static string? FullPathOrNull(string path)
    {
        try { return Path.GetFullPath(path); }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { return null; }
    }
}
