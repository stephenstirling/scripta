package scripta.software.core.utils;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.color.ICC_Profile;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.color.PDOutputIntent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import scripta.software.common.util.BundledTools;
import scripta.software.core.utils.PdfXStandard.GhostscriptVersion;

/**
 * Runs the actual Ghostscript PDF/X recipes, not just assertions about their command-line switches.
 * Linux exercises the PATH executable used in the Docker image. Windows CI stages the packaged
 * layout and sets SCRIPTA_TEST_TOOLS_PATH, exercising BundledTools' Windows executable mapping.
 */
class PdfXStandardIntegrationTest {

    @TempDir Path tempDir;

    @Test
    void realGhostscriptProducesEachSupportedPdfxPartWithAnEmbeddedCmykProfile() throws Exception {
        String toolsPath = System.getenv("SCRIPTA_TEST_TOOLS_PATH");
        if (toolsPath != null && !toolsPath.isBlank()) {
            System.setProperty(BundledTools.TOOLS_PATH_PROPERTY, toolsPath);
        }

        String executable = BundledTools.resolve("gs");
        GhostscriptVersion version = GhostscriptVersion.parse(run(List.of(executable, "--version")).output())
                .orElseThrow(() -> new AssertionError("Could not read Ghostscript version from " + executable));
        boolean requireAllParts = Boolean.parseBoolean(System.getenv("SCRIPTA_REQUIRE_PDFX_105"));
        if (requireAllParts) {
            assertThat(version.atLeast(PdfXStandard.NUMBERED_PDFX))
                    .as("Windows bundled Ghostscript must support numbered PDF/X parts")
                    .isTrue();
        }

        Path input = tempDir.resolve("input.pdf");
        createInputPdf(input);
        int tested = 0;
        for (PdfXStandard standard : PdfXStandard.values()) {
            if (!standard.supportedBy(version)) {
                continue;
            }
            convertAndVerify(executable, version, standard, input);
            tested++;
        }
        assertThat(tested).as("At least the universally supported PDF/X-3 recipe must run").isGreaterThan(0);
        if (requireAllParts) {
            assertThat(tested).isEqualTo(PdfXStandard.values().length);
        }
    }

    private void convertAndVerify(
            String executable, GhostscriptVersion version, PdfXStandard standard, Path input)
            throws Exception {
        Path work = Files.createDirectory(tempDir.resolve(standard.name()));
        Path profile = work.resolve("cmyk.icc");
        Path profileScript = work.resolve("copy_cmyk.ps");
        Path definition = work.resolve("pdfx_def.ps");
        Path output = work.resolve("output.pdf");
        Files.writeString(profileScript, PdfXStandard.COPY_CMYK_PROFILE);

        Result profileResult =
                run(
                        List.of(
                                executable,
                                "-q",
                                "-dNODISPLAY",
                                "-dNOSAFER",
                                "-sOutPath=" + forwardSlashes(profile),
                                forwardSlashes(profileScript),
                                "-c",
                                "quit"));
        assertThat(profileResult.exitCode())
                .as("Ghostscript must expose its default CMYK profile: " + profileResult.output())
                .isZero();
        assertThat(Files.size(profile)).isGreaterThan(1000);

        Files.writeString(definition, standard.definitionFile(profile, "Scripta PDF/X integration"));
        List<String> command = new ArrayList<>();
        command.add(executable);
        String workPath = forwardSlashes(work);
        String inputPath = forwardSlashes(input);
        String definitionPath = forwardSlashes(definition);
        String profilePath = forwardSlashes(profile);
        String outputPath = forwardSlashes(output);
        command.add("--permit-file-read=" + workPath);
        command.add("--permit-file-read=" + inputPath);
        command.add("--permit-file-read=" + definitionPath);
        command.add("--permit-file-read=" + profilePath);
        command.add("--permit-file-write=" + workPath);
        command.add("--permit-file-write=" + outputPath);
        command.addAll(standard.ghostscriptSwitches(version, profile));
        command.add("-dNOPAUSE");
        command.add("-dBATCH");
        command.add("-dNOOUTERSAVE");
        command.add("-sOutputFile=" + outputPath);
        command.add(definitionPath);
        command.add(inputPath);

        Result conversion = run(command);
        assertThat(conversion.exitCode())
                .as(standard.displayName() + " Ghostscript conversion: " + conversion.output())
                .isZero();
        assertThat(output).exists();

        try (PDDocument document = Loader.loadPDF(output.toFile())) {
            assertThat(document.getDocumentInformation().getCustomMetadataValue("GTS_PDFXVersion"))
                    .isEqualTo(standard.pdfxVersion());
            if (standard.pdfxConformance() != null) {
                assertThat(document.getDocumentInformation().getCustomMetadataValue("GTS_PDFXConformance"))
                        .isEqualTo(standard.pdfxConformance());
            }
            assertThat(Math.abs(document.getVersion() - Float.parseFloat(standard.compatibilityLevel())))
                    .as(standard.displayName() + " PDF compatibility level")
                    .isLessThan(0.001f);

            PDOutputIntent outputIntent =
                    document.getDocumentCatalog().getOutputIntents().stream()
                            .filter(
                                    intent ->
                                            "GTS_PDFX".equals(
                                                    intent.getCOSObject().getNameAsString(COSName.S)))
                            .findFirst()
                            .orElseThrow(() -> new AssertionError("Missing GTS_PDFX output intent"));
            Object profileObject =
                    outputIntent.getCOSObject().getDictionaryObject(COSName.getPDFName("DestOutputProfile"));
            assertThat(profileObject).isInstanceOf(COSStream.class);
            COSStream embeddedProfile = (COSStream) profileObject;
            int declaredComponents = embeddedProfile.getInt(COSName.N, -1);
            try (InputStream stream = embeddedProfile.createInputStream()) {
                ICC_Profile icc = ICC_Profile.getInstance(stream);
                assertThat(icc.getNumComponents()).isEqualTo(4);
                assertThat(declaredComponents).isEqualTo(4);
            }
        }
    }

    private static void createInputPdf(Path path) throws IOException {
        try (PDDocument document = new PDDocument()) {
            document.setVersion(1.4f);
            PDPage page = new PDPage(PDRectangle.A4);
            document.addPage(page);
            try (PDPageContentStream content = new PDPageContentStream(document, page)) {
                content.beginText();
                content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                content.newLineAtOffset(72, 720);
                content.showText("Scripta real Ghostscript PDF/X integration test");
                content.endText();
            }
            document.save(path.toFile());
        }
    }

    private static Result run(List<String> command) throws Exception {
        Process process = new ProcessBuilder(command).redirectErrorStream(true).start();
        // These commands are non-interactive; close stdin so Ghostscript cannot wait for input.
        process.getOutputStream().close();
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        AtomicReference<IOException> readFailure = new AtomicReference<>();
        Thread reader =
                Thread.ofVirtual()
                        .start(
                                () -> {
                                    try (InputStream stream = process.getInputStream()) {
                                        stream.transferTo(output);
                                    } catch (IOException e) {
                                        readFailure.set(e);
                                    }
                                });
        if (!process.waitFor(120, TimeUnit.SECONDS)) {
            process.destroyForcibly();
            process.waitFor();
            reader.join();
            throw new IOException(
                    "Ghostscript command timed out: "
                            + String.join(" ", command)
                            + System.lineSeparator()
                            + output.toString(java.nio.charset.StandardCharsets.UTF_8));
        }
        reader.join();
        if (readFailure.get() != null) {
            throw readFailure.get();
        }
        return new Result(
                process.exitValue(), output.toString(java.nio.charset.StandardCharsets.UTF_8));
    }

    private static String forwardSlashes(Path path) {
        return path.toAbsolutePath().toString().replace('\\', '/');
    }

    private record Result(int exitCode, String output) {}
}
