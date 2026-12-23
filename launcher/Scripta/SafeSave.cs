namespace Scripta.Launcher;

/// <summary>Why a save didn't happen. The page explains each one and offers Save as.</summary>
internal enum SaveProblem
{
    None,
    /// <summary>The file has the read-only attribute.</summary>
    ReadOnly,
    /// <summary>Another program holds the file open and won't let it be replaced.</summary>
    InUse,
    /// <summary>The file on disk changed after Scripta opened it.</summary>
    Changed,
    /// <summary>The file, or its folder, is no longer there.</summary>
    Missing,
    /// <summary>Windows won't let Scripta write in the folder.</summary>
    NoAccess,
    /// <summary>Writing failed part way (a full disk, a lost network drive). The original is untouched.</summary>
    Failed,
}

/// <param name="Modified">The saved file's last-write time in Unix milliseconds, for the next save's change check.</param>
internal sealed record SaveOutcome(SaveProblem Problem, string Path, long Modified = 0, string? Detail = null)
{
    public bool Saved => Problem == SaveProblem.None;
}

/// <summary>
/// Writes a document without ever leaving the original damaged: the new bytes go to a hidden file in the same folder,
/// are flushed to disk, and only then take the original's place in one step (Windows' ReplaceFile, which also keeps
/// the original's attributes and permissions). Any failure before that step leaves the original as it was.
/// </summary>
internal static class SafeSave
{
    /// <summary>The last-write time Scripta compares at the next save, in Unix milliseconds.</summary>
    public static long ModifiedOf(string path) =>
        new DateTimeOffset(File.GetLastWriteTimeUtc(path)).ToUnixTimeMilliseconds();

    /// <summary>
    /// What stops <paramref name="path"/> being replaced, checked before anything is written.
    /// <paramref name="openedModified"/> is the last-write time when the document was opened or last saved; pass
    /// null when the user chose the file in Save as, where Windows has already asked about replacing it.
    /// </summary>
    public static SaveProblem Check(string path, long? openedModified)
    {
        var folder = Path.GetDirectoryName(path);
        if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return SaveProblem.Missing;
        if (!File.Exists(path)) return openedModified is null ? SaveProblem.None : SaveProblem.Missing;
        if ((File.GetAttributes(path) & FileAttributes.ReadOnly) != 0) return SaveProblem.ReadOnly;
        if (openedModified is { } opened && ModifiedOf(path) != opened) return SaveProblem.Changed;
        try
        {
            // Programs that lock a document (Acrobat, Word) refuse to share writing; opening it for writing shows that.
            using var probe = new FileStream(path, FileMode.Open, FileAccess.ReadWrite,
                FileShare.ReadWrite | FileShare.Delete);
        }
        catch (UnauthorizedAccessException)
        {
            return SaveProblem.NoAccess;
        }
        catch (IOException)
        {
            return SaveProblem.InUse;
        }
        return SaveProblem.None;
    }

    /// <summary>Saves <paramref name="data"/> as <paramref name="path"/>, after <see cref="Check"/> passes.</summary>
    public static SaveOutcome Write(string path, Stream data, long? openedModified)
    {
        var problem = Check(path, openedModified);
        if (problem != SaveProblem.None) return new SaveOutcome(problem, path);

        var folder = Path.GetDirectoryName(path)!;
        var stem = $"~{Path.GetFileName(path)}.{Guid.NewGuid():N}";
        var temp = Path.Combine(folder, stem + ".scripta-save");
        try
        {
            using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                File.SetAttributes(temp, FileAttributes.Hidden);
                data.CopyTo(output);
                if (output.Length == 0) throw new IOException("Scripta was given an empty document to save.");
                output.Flush(flushToDisk: true);
            }
            File.SetAttributes(temp, FileAttributes.Normal);
            Promote(temp, path, Path.Combine(folder, stem + ".scripta-backup"));
            return new SaveOutcome(SaveProblem.None, path, ModifiedOf(path));
        }
        catch (UnauthorizedAccessException e)
        {
            return new SaveOutcome(SaveProblem.NoAccess, path, Detail: e.Message);
        }
        catch (IOException e)
        {
            // A sharing violation at the last step means a program opened the file after the check.
            var inUse = (e.HResult & 0xFFFF) is 32 or 33 && File.Exists(temp);
            return new SaveOutcome(inUse ? SaveProblem.InUse : SaveProblem.Failed, path, Detail: e.Message);
        }
        finally
        {
            TryDelete(temp);
        }
    }

    /// <summary>
    /// Puts the finished <paramref name="temp"/> in <paramref name="path"/>'s place. The original is kept as
    /// <paramref name="backup"/> until the swap is done, and put back if Windows stopped half way.
    /// </summary>
    public static void Promote(string temp, string path, string backup)
    {
        if (!File.Exists(path))
        {
            File.Move(temp, path);
            return;
        }
        try
        {
            File.Replace(temp, path, backup, ignoreMetadataErrors: true);
        }
        catch
        {
            if (!File.Exists(path) && File.Exists(backup)) File.Move(backup, path);
            throw;
        }
        TryDelete(backup);
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.SetAttributes(path, FileAttributes.Normal);
                File.Delete(path);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }
    }
}
