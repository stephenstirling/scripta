using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace Scripta.Launcher;

/// <summary>
/// One Scripta at a time. A second launch brings the first window forward and hands it any files it was given,
/// and <c>Scripta.exe --quit</c> closes the running one, which is how Integra gets it out of the way before an update.
/// </summary>
internal static class SingleInstance
{
    private const string MutexName = @"Local\Scripta.SingleInstance";
    private const string ShowEventName = @"Local\Scripta.Show";
    private const string QuitEventName = @"Local\Scripta.Quit";
    private static readonly string FilesPipeName = $"Scripta.Files.{System.Diagnostics.Process.GetCurrentProcess().SessionId}";
    private static readonly TimeSpan QuitWait = TimeSpan.FromSeconds(40);
    // Long enough for the first Scripta to get from claiming the mutex to listening, which happens before the engine starts.
    private static readonly TimeSpan SendWait = TimeSpan.FromSeconds(15);
    private const int AsfwAny = -1;

    private static Mutex? _mutex;

    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int processId);

    /// <summary>True when this process is the only Scripta; keeps the claim until the process ends.</summary>
    public static bool TryClaim()
    {
        _mutex = new Mutex(initiallyOwned: true, MutexName, out var first);
        return first;
    }

    public static void RequestShow()
    {
        // A copy started from Explorer may bring a window forward; the running Scripta may not unless allowed.
        AllowSetForegroundWindow(AsfwAny);
        Signal(ShowEventName);
    }

    /// <summary>Asks a running Scripta to close and waits for it to go. True when none is left.</summary>
    public static bool RequestQuit()
    {
        if (!Mutex.TryOpenExisting(MutexName, out var running)) return true;
        running.Dispose();
        Signal(QuitEventName);

        var deadline = DateTime.UtcNow + QuitWait;
        while (DateTime.UtcNow < deadline)
        {
            if (!Mutex.TryOpenExisting(MutexName, out var still)) return true;
            still.Dispose();
            Thread.Sleep(250);
        }
        return false;
    }

    /// <summary>Hands files to the running Scripta, which also comes forward. False when it couldn't be reached.</summary>
    public static bool SendFiles(FileRequest request)
    {
        AllowSetForegroundWindow(AsfwAny);
        try
        {
            using var pipe = new NamedPipeClientStream(".", FilesPipeName, PipeDirection.Out, PipeOptions.CurrentUserOnly);
            pipe.Connect((int)SendWait.TotalMilliseconds);
            JsonSerializer.Serialize(pipe, request);
            return true;
        }
        catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>
    /// Starts watching for show and quit requests and for files from other Scripta processes. Files are passed to
    /// <paramref name="onFiles"/> on a background thread, possibly before the window has a handle.
    /// </summary>
    public static void Listen(MainForm form, Action<FileRequest> onFiles)
    {
        var show = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName);
        var quit = new EventWaitHandle(false, EventResetMode.AutoReset, QuitEventName);
        new Thread(() =>
        {
            while (true)
            {
                var which = WaitHandle.WaitAny(new WaitHandle[] { show, quit });
                if (!form.IsHandleCreated) continue;
                if (which == 0) form.BeginInvoke(new Action(form.ShowAndActivate));
                else form.BeginInvoke(new Action(form.Close));
            }
        })
        { IsBackground = true, Name = "scripta-single-instance" }.Start();

        new Thread(() => ReceiveFiles(onFiles)) { IsBackground = true, Name = "scripta-files" }.Start();
    }

    private static void ReceiveFiles(Action<FileRequest> onFiles)
    {
        while (true)
        {
            try
            {
                using var pipe = new NamedPipeServerStream(FilesPipeName, PipeDirection.In, NamedPipeServerStream.MaxAllowedServerInstances,
                    PipeTransmissionMode.Byte, PipeOptions.CurrentUserOnly);
                pipe.WaitForConnection();
                // Only the paths that exist count: another program of this user could write here too.
                if (JsonSerializer.Deserialize<FileRequest>(pipe) is { Paths: { } paths } request &&
                    FileRequest.FromArgs(paths) is { } checkedPaths)
                    onFiles(checkedPaths with { Combine = request.Combine });
            }
            catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
            {
                // A sender that gave up or sent garbage; keep listening.
            }
        }
    }

    private static void Signal(string name)
    {
        if (EventWaitHandle.TryOpenExisting(name, out var handle))
        {
            using (handle) handle.Set();
        }
    }
}
