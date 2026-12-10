using System.Text.Json;
using Microsoft.Win32;

namespace Scripta;

/// <summary>
/// Integra installs and updates the suite. When it installed this Scripta, the page hides its own update check and
/// says Integra handles updates; this answers both questions and opens Integra.
/// </summary>
internal static class IntegraUpdates
{
    private const string AppId = "scripta";

    // Integra's installer is per user, so its Inno Setup uninstall entry (AppId in Integra's installer/Integra.iss) is under HKCU.
    private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\{6F2B8C1E-4D7A-4C3B-9E15-7A1D3B0C9F42}_is1";

    private static string LocalAppData => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

    /// <summary>
    /// True when Integra's list of what it installed (%LOCALAPPDATA%\Integra\installed.json) has Scripta. Integra writes
    /// only its own installs there; any problem reading it counts as "not installed by Integra".
    /// </summary>
    public static bool InstalledByIntegra()
    {
        try
        {
            var list = Path.Combine(LocalAppData, "Integra", "installed.json");
            if (!File.Exists(list)) return false;
            using var doc = JsonDocument.Parse(File.ReadAllText(list));
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return false;
            foreach (var record in doc.RootElement.EnumerateArray())
            {
                if (record.ValueKind != JsonValueKind.Object) continue;
                foreach (var property in record.EnumerateObject())
                    if (property.Name.Equals("id", StringComparison.OrdinalIgnoreCase)
                        && property.Value.ValueKind == JsonValueKind.String
                        && string.Equals(property.Value.GetString(), AppId, StringComparison.OrdinalIgnoreCase))
                        return true;
            }
            return false;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return false;
        }
    }

    /// <summary>Integra.exe, from its uninstall entry or its default folder; null when Integra isn't installed.</summary>
    public static string? ExePath()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(UninstallKey);
            if (key?.GetValue("InstallLocation") is string folder && File.Exists(Path.Combine(folder, "Integra.exe")))
                return Path.Combine(folder, "Integra.exe");
        }
        catch (Exception e) when (e is System.Security.SecurityException or IOException or UnauthorizedAccessException)
        {
            // Fall back to the default folder below.
        }
        var standard = Path.Combine(LocalAppData, "Programs", "Integra", "Integra.exe");
        return File.Exists(standard) ? standard : null;
    }

    public static void Open()
    {
        if (ExePath() is not { } exe) return;
        try
        {
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(exe)
            {
                Arguments = "--updates",
                UseShellExecute = true,
            });
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            // Nothing to show: the page's button simply does nothing if Integra won't start.
        }
    }
}
