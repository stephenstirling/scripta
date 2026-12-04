using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using Microsoft.Win32;

namespace Scripta.Launcher;

/// <summary>
/// The "Scripta" printer: Windows' own Microsoft Print to PDF driver, with a port that is a file path
/// (<see cref="PrintWatcher.PortFile"/>) so it saves there without asking, for <see cref="PrintWatcher"/> to open.
/// Adding or removing a printer needs an administrator, so both run an elevated PowerShell and Windows asks first.
/// </summary>
internal static class ScriptaPrinter
{
    public const string Name = "Scripta";
    private const string Driver = "Microsoft Print To PDF";
    private const int NoDriverExit = 3;
    private const int Cancelled = 1223; // ERROR_CANCELLED: "No" on the administrator prompt

    /// <summary>A failure to show the person as it is.</summary>
    public sealed class PrinterException(string message) : Exception(message);

    public static bool IsInstalled()
    {
        using var key = Registry.LocalMachine.OpenSubKey($@"SYSTEM\CurrentControlSet\Control\Print\Printers\{Name}");
        return key is not null;
    }

    /// <summary>Blocks until Windows' prompt is answered and the printer exists, then starts the watcher.</summary>
    public static void Add()
    {
        Directory.CreateDirectory(PrintWatcher.Folder);
        var port = Literal(PrintWatcher.PortFile);
        RunElevated($$"""
            if (-not (Get-PrinterDriver -Name '{{Driver}}' -ErrorAction SilentlyContinue)) { exit {{NoDriverExit}} }
            Get-Printer -Name '{{Name}}' -ErrorAction SilentlyContinue | Remove-Printer
            if (-not (Get-PrinterPort -Name {{port}} -ErrorAction SilentlyContinue)) { Add-PrinterPort -Name {{port}} }
            Add-Printer -Name '{{Name}}' -DriverName '{{Driver}}' -PortName {{port}}
            """);
        PrintWatcher.Enable();
    }

    public static void Remove()
    {
        var port = Literal(PrintWatcher.PortFile);
        RunElevated($$"""
            Get-Printer -Name '{{Name}}' -ErrorAction SilentlyContinue | Remove-Printer
            Get-PrinterPort -Name {{port}} -ErrorAction SilentlyContinue | Remove-PrinterPort
            """);
        PrintWatcher.Disable();
    }

    private static void RunElevated(string body)
    {
        var script = "$ErrorActionPreference = 'Stop'\ntry {\n" + body + "\n} catch { exit 1 }\nexit 0";
        var encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
        var start = new ProcessStartInfo("powershell.exe",
            $"-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand {encoded}")
        {
            UseShellExecute = true,
            Verb = "runas",
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        Process? process;
        try
        {
            process = Process.Start(start);
        }
        catch (Win32Exception e) when (e.NativeErrorCode == Cancelled)
        {
            throw new PrinterException("Windows needs an administrator's permission to change printers, and it wasn't given.");
        }
        if (process is null) throw new PrinterException("Windows didn't start the printer setup.");
        using (process)
        {
            process.WaitForExit();
            switch (process.ExitCode)
            {
                case 0: return;
                case NoDriverExit:
                    throw new PrinterException("Microsoft Print to PDF is turned off on this PC. Turn it on in Windows Features, then try again.");
                default:
                    throw new PrinterException("Windows couldn't change the Scripta printer.");
            }
        }
    }

    private static string Literal(string value) => "'" + value.Replace("'", "''", StringComparison.Ordinal) + "'";
}
