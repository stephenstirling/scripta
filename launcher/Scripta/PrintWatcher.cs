using System.Diagnostics;
using Microsoft.Win32;

namespace Scripta.Launcher;

/// <summary>
/// <c>Scripta.exe --print-watch</c>: the small background copy that turns a print to the "Scripta" printer into an
/// open document. The printer (<see cref="ScriptaPrinter"/>) is Windows' own Microsoft Print to PDF with its output
/// sent to <see cref="PortFile"/>; this waits for each finished file there, moves it aside under a dated name, and
/// opens it in Scripta. No window and no engine. One per signed-in user; started at sign-in from the Run key while
/// the printer exists, and closed by <c>Scripta.exe --quit</c> so an update can replace Scripta.exe.
/// </summary>
internal static class PrintWatcher
{
    private const string MutexName = @"Local\Scripta.PrintWatch";
    private const string QuitEventName = @"Local\Scripta.PrintWatch.Quit";
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValue = "ScriptaPrinter";
    private static readonly TimeSpan KeepPrinted = TimeSpan.FromDays(7);
    // The spooler doesn't say when a file is done; a change, or failing that this often, prompts another look.
    private static readonly TimeSpan Recheck = TimeSpan.FromSeconds(3);

    public static string Folder { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Scripta", "printed");

    /// <summary>Where Windows writes each print. Its full path is also the printer port's name.</summary>
    public static string PortFile { get; } = Path.Combine(Folder, "incoming.pdf");

    public static int Run()
    {
        using var mutex = new Mutex(initiallyOwned: true, MutexName, out var first);
        if (!first) return 0;
        using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, QuitEventName);
        using var changed = new AutoResetEvent(false);

        Directory.CreateDirectory(Folder);
        DeleteOldPrints();
        using var watcher = new FileSystemWatcher(Folder, Path.GetFileName(PortFile))
        {
            NotifyFilter = NotifyFilters.FileName | NotifyFilters.LastWrite | NotifyFilters.Size,
        };
        watcher.Created += (_, _) => changed.Set();
        watcher.Changed += (_, _) => changed.Set();
        watcher.Renamed += (_, _) => changed.Set();
        watcher.EnableRaisingEvents = true;

        while (true)
        {
            TryCollect();
            if (WaitHandle.WaitAny(new WaitHandle[] { quit, changed }, Recheck) == 0) return 0;
        }
    }

    /// <summary>Starts the watcher now and at every sign-in.</summary>
    public static void Enable()
    {
        var exe = Environment.ProcessPath;
        if (exe is null) return;
        using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
            key.SetValue(RunValue, $"\"{exe}\" --print-watch");
        Process.Start(new ProcessStartInfo(exe, "--print-watch") { UseShellExecute = false })?.Dispose();
    }

    public static void Disable()
    {
        using (var key = Registry.CurrentUser.OpenSubKey(RunKey, writable: true))
            key?.DeleteValue(RunValue, throwOnMissingValue: false);
        RequestQuit();
    }

    /// <summary>Asks a running watcher to stop and waits briefly for it to go. True when none is left.</summary>
    public static bool RequestQuit()
    {
        if (!Mutex.TryOpenExisting(MutexName, out var running)) return true;
        running.Dispose();
        if (EventWaitHandle.TryOpenExisting(QuitEventName, out var quit))
        {
            using (quit) quit.Set();
        }
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(10);
        while (DateTime.UtcNow < deadline)
        {
            if (!Mutex.TryOpenExisting(MutexName, out var still)) return true;
            still.Dispose();
            Thread.Sleep(200);
        }
        return false;
    }

    private static void TryCollect()
    {
        if (!IsComplete(PortFile)) return;
        var target = Path.Combine(Folder, $"Printed {DateTime.Now:yyyy-MM-dd HHmmss}.pdf");
        try
        {
            for (var n = 2; File.Exists(target); n++)
                target = Path.Combine(Folder, $"Printed {DateTime.Now:yyyy-MM-dd HHmmss} ({n}).pdf");
            File.Move(PortFile, target);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return;
        }
        var exe = Environment.ProcessPath;
        if (exe is not null)
            Process.Start(new ProcessStartInfo(exe) { UseShellExecute = false, ArgumentList = { target } })?.Dispose();
    }

    /// <summary>
    /// True once the spooler has finished writing: the file can be opened exclusively and ends with a PDF trailer.
    /// A file still being written fails one or the other, and is looked at again on its next change.
    /// </summary>
    internal static bool IsComplete(string path)
    {
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.None);
            if (stream.Length < 8) return false;
            var tail = new byte[(int)Math.Min(1024, stream.Length)];
            stream.Seek(-tail.Length, SeekOrigin.End);
            stream.ReadExactly(tail);
            return System.Text.Encoding.ASCII.GetString(tail).Contains("%%EOF", StringComparison.Ordinal);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    // Each print is opened (and so copied into Scripta) as soon as it lands; the file is only kept as a fallback.
    private static void DeleteOldPrints()
    {
        foreach (var file in Directory.EnumerateFiles(Folder, "Printed *.pdf"))
        {
            try
            {
                if (DateTime.UtcNow - File.GetLastWriteTimeUtc(file) > KeepPrinted) File.Delete(file);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
            }
        }
    }
}
