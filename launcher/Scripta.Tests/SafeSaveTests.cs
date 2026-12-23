using Scripta.Launcher;
using Xunit;

namespace Scripta.Tests;

public sealed class SafeSaveTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("scripta-save-").FullName;
    private static readonly byte[] Original = "%PDF-1.7 original"u8.ToArray();
    private static readonly byte[] Edited = "%PDF-1.7 edited, with a drawing"u8.ToArray();

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_folder)) File.SetAttributes(file, FileAttributes.Normal);
        Directory.Delete(_folder, recursive: true);
    }

    private string Document()
    {
        var path = Path.Combine(_folder, "report.pdf");
        File.WriteAllBytes(path, Original);
        return path;
    }

    private void OnlyTheDocumentRemains(string path) =>
        Assert.Equal(new[] { path }, Directory.GetFiles(_folder));

    [Fact]
    public void Saving_replaces_the_original_in_place_with_no_copies()
    {
        var path = Document();
        var outcome = SafeSave.Write(path, new MemoryStream(Edited), SafeSave.ModifiedOf(path));

        Assert.True(outcome.Saved);
        Assert.Equal(Edited, File.ReadAllBytes(path));
        Assert.Equal(SafeSave.ModifiedOf(path), outcome.Modified);
        OnlyTheDocumentRemains(path);
    }

    [Fact]
    public void Saving_again_works_with_the_time_the_last_save_returned()
    {
        var path = Document();
        var first = SafeSave.Write(path, new MemoryStream(Edited), SafeSave.ModifiedOf(path));
        var second = SafeSave.Write(path, new MemoryStream(Original), first.Modified);

        Assert.True(second.Saved);
        Assert.Equal(Original, File.ReadAllBytes(path));
    }

    [Fact]
    public void A_save_that_fails_part_way_leaves_the_original_untouched()
    {
        var path = Document();
        var before = SafeSave.ModifiedOf(path);
        var outcome = SafeSave.Write(path, new FailingStream(Edited), before);

        Assert.Equal(SaveProblem.Failed, outcome.Problem);
        Assert.Equal(Original, File.ReadAllBytes(path));
        Assert.Equal(before, SafeSave.ModifiedOf(path));
        OnlyTheDocumentRemains(path);
    }

    [Fact]
    public void An_empty_document_is_never_written_over_the_original()
    {
        var path = Document();
        var outcome = SafeSave.Write(path, new MemoryStream(), SafeSave.ModifiedOf(path));

        Assert.Equal(SaveProblem.Failed, outcome.Problem);
        Assert.Equal(Original, File.ReadAllBytes(path));
        OnlyTheDocumentRemains(path);
    }

    [Fact]
    public void A_read_only_file_is_refused()
    {
        var path = Document();
        File.SetAttributes(path, FileAttributes.ReadOnly);
        var outcome = SafeSave.Write(path, new MemoryStream(Edited), SafeSave.ModifiedOf(path));

        Assert.Equal(SaveProblem.ReadOnly, outcome.Problem);
        Assert.Equal(Original, File.ReadAllBytes(path));
    }

    [Fact]
    public void A_file_another_program_holds_open_is_refused()
    {
        var path = Document();
        var opened = SafeSave.ModifiedOf(path);
        // As a reader that won't share writing holds it (Acrobat, Word).
        using (new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            var outcome = SafeSave.Write(path, new MemoryStream(Edited), opened);
            Assert.Equal(SaveProblem.InUse, outcome.Problem);
        }
        Assert.Equal(Original, File.ReadAllBytes(path));
        OnlyTheDocumentRemains(path);
    }

    [Fact]
    public void A_file_changed_since_it_was_opened_is_refused()
    {
        var path = Document();
        var opened = SafeSave.ModifiedOf(path);
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(5));
        var outcome = SafeSave.Write(path, new MemoryStream(Edited), opened);

        Assert.Equal(SaveProblem.Changed, outcome.Problem);
        Assert.Equal(Original, File.ReadAllBytes(path));
    }

    [Fact]
    public void A_file_deleted_since_it_was_opened_is_refused()
    {
        var path = Document();
        var opened = SafeSave.ModifiedOf(path);
        File.Delete(path);

        Assert.Equal(SaveProblem.Missing, SafeSave.Write(path, new MemoryStream(Edited), opened).Problem);
        Assert.False(File.Exists(path));
    }

    [Fact]
    public void Save_as_writes_a_new_file()
    {
        var path = Path.Combine(_folder, "Untitled.pdf");
        var outcome = SafeSave.Write(path, new MemoryStream(Edited), openedModified: null);

        Assert.True(outcome.Saved);
        Assert.Equal(Edited, File.ReadAllBytes(path));
        OnlyTheDocumentRemains(path);
    }

    [Fact]
    public void Save_as_over_an_existing_file_replaces_it_once_Windows_has_asked()
    {
        var path = Document();
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddDays(-1));
        var outcome = SafeSave.Write(path, new MemoryStream(Edited), openedModified: null);

        Assert.True(outcome.Saved);
        Assert.Equal(Edited, File.ReadAllBytes(path));
    }

    [Fact]
    public void Save_as_into_a_folder_that_is_gone_is_refused()
    {
        var path = Path.Combine(_folder, "gone", "report.pdf");
        Assert.Equal(SaveProblem.Missing, SafeSave.Write(path, new MemoryStream(Edited), null).Problem);
    }

    [Fact]
    public void The_original_keeps_its_attributes()
    {
        var path = Document();
        File.SetAttributes(path, FileAttributes.Archive | FileAttributes.NotContentIndexed);
        SafeSave.Write(path, new MemoryStream(Edited), SafeSave.ModifiedOf(path));

        Assert.True(File.GetAttributes(path).HasFlag(FileAttributes.NotContentIndexed));
        Assert.False(File.GetAttributes(path).HasFlag(FileAttributes.Hidden));
    }

    [Fact]
    public void A_swap_that_fails_puts_the_original_back()
    {
        var path = Document();
        var temp = Path.Combine(_folder, "~report.pdf.x.scripta-save");
        File.WriteAllBytes(temp, Edited);
        // Holding the finished copy without sharing deletion stops Windows moving it into place.
        using (new FileStream(temp, FileMode.Open, FileAccess.Read, FileShare.Read))
            Assert.ThrowsAny<IOException>(() => SafeSave.Promote(temp, path, Path.Combine(_folder, "~report.pdf.x.scripta-backup")));

        Assert.Equal(Original, File.ReadAllBytes(path));
        Assert.False(File.Exists(Path.Combine(_folder, "~report.pdf.x.scripta-backup")));
    }

    /// <summary>Gives part of the document, then fails as a lost network drive or full disk would.</summary>
    private sealed class FailingStream(byte[] data) : MemoryStream(data)
    {
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (Position > 0) throw new IOException("The network path was not found.");
            return base.Read(buffer, offset, Math.Min(count, 8));
        }

        public override int Read(Span<byte> buffer) => Read(buffer.ToArray(), 0, buffer.Length);
    }
}

public sealed class SaveRequestTests
{
    private static string Uri(string json) => "https://scripta.save/?m=" + System.Uri.EscapeDataString(json);

    [Fact]
    public void A_save_with_a_path_saves_in_place()
    {
        var request = SaveRequest.Parse(Uri("""{"mode":"save","name":"report.pdf","path":"C:\\Docs\\report.pdf","modified":1766480000000}"""));
        Assert.Equal(new SaveRequest("save", "report.pdf", @"C:\Docs\report.pdf", 1766480000000), request);
    }

    [Fact]
    public void A_save_with_no_file_yet_becomes_save_as()
    {
        Assert.Equal("saveAs", SaveRequest.Parse(Uri("""{"mode":"save","name":"Untitled.pdf"}"""))!.Mode);
    }

    [Fact]
    public void Names_are_kept_to_a_file_name_and_paths_must_be_full()
    {
        var request = SaveRequest.Parse(Uri("""{"mode":"save","name":"..\\..\\evil.pdf","path":"relative\\x.pdf"}"""))!;
        Assert.Equal("evil.pdf", request.Name);
        Assert.Null(request.Path);
    }

    [Theory]
    [InlineData("https://scripta.save/")]
    [InlineData("https://scripta.save/?m=not-json")]
    [InlineData("https://scripta.save/?m=%7B%22mode%22%3A%22delete%22%2C%22name%22%3A%22a.pdf%22%7D")]
    public void Anything_else_is_rejected(string uri) => Assert.Null(SaveRequest.Parse(uri));
}
