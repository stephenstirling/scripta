namespace Scripta.Launcher;

internal static class Program
{
    /// <summary>
    /// Normal start opens the window; file paths open those files, or with a <see cref="FileRequest.Actions"/> switch
    /// (<c>--combine</c>, <c>--convert</c>…) start that tool on them; <c>--scan</c> and <c>--browse</c> are the jump
    /// list's tasks. All go to the Scripta already running if there is one. <c>--quit</c> closes a running Scripta and
    /// the print watcher. <c>--print-watch</c> runs <see cref="PrintWatcher"/>. <c>--selftest &lt;file&gt;</c>
    /// starts the engine without a window, writes the outcome to the file and exits; the build uses it
    /// to prove a packaged copy starts. <c>--build-startup-cache &lt;file&gt;</c> runs <see cref="StartupCache.Build"/>
    /// the same way. <c>--measure-open &lt;file&gt;</c> times a start with the window off-screen (see <see cref="OpenTimer"/>).
    /// </summary>
    [STAThread]
    private static int Main(string[] args)
    {
        // Both must be gone before an update can replace Scripta.exe.
        if (args.Contains("--quit")) return PrintWatcher.RequestQuit() & SingleInstance.RequestQuit() ? 0 : 1;
        if (args.Contains("--print-watch")) return PrintWatcher.Run();

        var selfTest = Array.IndexOf(args, "--selftest");
        if (selfTest >= 0) return SelfTest(selfTest + 1 < args.Length ? args[selfTest + 1] : "selftest.txt");
        var buildCache = Array.IndexOf(args, "--build-startup-cache");
        if (buildCache >= 0) return StartupCache.Build(buildCache + 1 < args.Length ? args[buildCache + 1] : "startup-cache.txt");
        var measure = Array.IndexOf(args, "--measure-open");
        if (measure >= 0)
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm(timer: new OpenTimer(measure + 1 < args.Length ? args[measure + 1] : "open-time.txt")));
            return 0;
        }

        AppIdentity.Claim();
        var files = FileRequest.FromArgs(args);
        if (!SingleInstance.TryClaim())
        {
            if (files is null || !SingleInstance.SendFiles(files)) SingleInstance.RequestShow();
            return 0;
        }

        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm(files));
        return 0;
    }

    private static int SelfTest(string resultFile)
    {
        using var engine = new Engine();
        try
        {
            engine.Start();
            var ready = engine.WaitUntilReadyAsync(TimeSpan.FromMinutes(3)).GetAwaiter().GetResult();
            File.WriteAllText(resultFile, ready ? $"READY {engine.Port}" : $"FAILED{Environment.NewLine}{engine.LogTail()}");
            return ready ? 0 : 1;
        }
        catch (Exception e) when (e is IOException or System.ComponentModel.Win32Exception)
        {
            File.WriteAllText(resultFile, $"FAILED {e.Message}");
            return 1;
        }
    }
}
