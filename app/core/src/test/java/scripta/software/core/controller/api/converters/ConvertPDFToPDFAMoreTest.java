package scripta.software.core.controller.api.converters;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.color.PDOutputIntent;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import scripta.software.common.configuration.RuntimePathConfig;
import scripta.software.common.service.PdfaLevelAServiceInterface;
import scripta.software.common.util.ExceptionUtils;
import scripta.software.common.util.ProcessExecutor;
import scripta.software.common.util.ProcessExecutor.ProcessExecutorResult;
import scripta.software.common.util.TempFile;
import scripta.software.common.util.TempFileManager;
import scripta.software.common.util.WebResponseUtils;
import scripta.software.core.model.api.converters.PdfToPdfARequest;
import scripta.software.core.service.VeraPDFService;

/**
 * Additional coverage for {@link ConvertPDFToPDFA} focusing on the end-to-end conversion flows
 * (handlePdfAConversion / handlePdfXConversion / convertPDDocumentToPDFA) and the Ghostscript
 * command builders. The external ghostscript/qpdf boundary is mocked with mockStatic, so no real
 * binary is ever executed.
 */
@DisplayName("ConvertPDFToPDFA additional flow tests")
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ConvertPDFToPDFAMoreTest {

    @TempDir Path tempDir;

    @Mock private RuntimePathConfig runtimePathConfig;
    @Mock private VeraPDFService veraPDFService;
    @Mock private PdfaLevelAServiceInterface pdfaLevelAService;
    @Mock private TempFileManager tempFileManager;

    private ConvertPDFToPDFA newController() {
        return new ConvertPDFToPDFA(
                runtimePathConfig, veraPDFService, pdfaLevelAService, tempFileManager);
    }

    private static ResponseEntity<Resource> streamingOk(byte[] bytes) {
        return ResponseEntity.ok(new ByteArrayResource(bytes));
    }

    // ---- reflection helpers ----------------------------------------------------------------

    @SuppressWarnings("unchecked")
    private <T> T invokeInstance(Object target, String methodName, Object... args)
            throws Exception {
        Method method = findMethod(methodName, args.length);
        method.setAccessible(true);
        try {
            return (T) method.invoke(target, args);
        } catch (InvocationTargetException e) {
            Throwable cause = e.getCause();
            if (cause instanceof Exception ex) {
                throw ex;
            }
            throw new RuntimeException(cause);
        }
    }

    private static Method findMethod(String methodName, int argCount) {
        for (Method method : ConvertPDFToPDFA.class.getDeclaredMethods()) {
            if (method.getName().equals(methodName) && method.getParameterCount() == argCount) {
                return method;
            }
        }
        throw new IllegalStateException(
                "No method " + methodName + " with " + argCount + " params");
    }

    private static Object resolvePdfaProfile(String token) throws Exception {
        Class<?> enumClass = null;
        for (Class<?> inner : ConvertPDFToPDFA.class.getDeclaredClasses()) {
            if (inner.getSimpleName().equals("PdfaProfile")) {
                enumClass = inner;
            }
        }
        Method m = enumClass.getDeclaredMethod("fromRequest", String.class);
        m.setAccessible(true);
        return m.invoke(null, token);
    }

    // ---- pdf builders ----------------------------------------------------------------------

    private PDDocument simplePdf() throws IOException {
        PDDocument document = new PDDocument();
        PDPage page = new PDPage(PDRectangle.A4);
        document.addPage(page);
        try (PDPageContentStream cs = new PDPageContentStream(document, page)) {
            cs.beginText();
            cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
            cs.newLineAtOffset(100, 700);
            cs.showText("hello world");
            cs.endText();
        }
        return document;
    }

    private byte[] simplePdfBytes() throws IOException {
        try (PDDocument document = simplePdf()) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            document.save(baos);
            return baos.toByteArray();
        }
    }

    /** What Ghostscript writes for PDF/X: the version in the document information and the intent. */
    private byte[] pdfxPdfBytes() throws IOException {
        try (PDDocument document = simplePdf()) {
            document.getDocumentInformation().setCustomMetadataValue("GTS_PDFXVersion", "PDF/X-3:2002");
            try (var profile = getClass().getResourceAsStream("/icc/sRGB2014.icc")) {
                if (profile == null) throw new IOException("Missing test ICC profile");
                PDOutputIntent intent = new PDOutputIntent(document, profile);
                intent.setInfo("Scripta test output intent");
                intent.setOutputConditionIdentifier("Scripta test profile");
                intent.getCOSObject().setName(COSName.S, "GTS_PDFX");
                document.getDocumentCatalog().addOutputIntent(intent);
            }
            // PDFBox's default catalog version is 1.4 and PDDocument.setVersion cannot downgrade it.
            document.getDocumentCatalog().getCOSObject().removeItem(COSName.VERSION);
            document.getDocument().setVersion(1.3f);
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            document.save(baos);
            // PDFBox will not downgrade a newly created document's header version. The mock
            // output needs a genuine PDF 1.3 header, not just PDF/X metadata claiming it is 1.3.
            String serialized = new String(baos.toByteArray(), StandardCharsets.ISO_8859_1);
            serialized = serialized.replaceFirst("%PDF-1\\.[0-9]", "%PDF-1.3");
            serialized = serialized.replaceAll("/Version\\s*/1\\.[0-9]+", "");
            return serialized.getBytes(StandardCharsets.ISO_8859_1);
        }
    }

    private MockMultipartFile pdfFile() throws IOException {
        return new MockMultipartFile("fileInput", "input.pdf", "application/pdf", simplePdfBytes());
    }

    /**
     * Sets up a single ProcessExecutor mock returned for every Processes value. The command list
     * decides the result: ghostscript conversion commands write a valid output pdf, version/probe
     * commands return rc 0, everything else returns rc 0 without side effects.
     */
    private ProcessExecutor wireProcessExecutor(MockedStatic<ProcessExecutor> pe, int gsConvertRc)
            throws Exception {
        ProcessExecutor executor = Mockito.mock(ProcessExecutor.class);
        pe.when(() -> ProcessExecutor.getInstance(any(ProcessExecutor.Processes.class)))
                .thenReturn(executor);
        pe.when(
                        () ->
                                ProcessExecutor.getInstance(
                                        any(ProcessExecutor.Processes.class), Mockito.anyBoolean()))
                .thenReturn(executor);

        ProcessExecutorResult okResult = mock(ProcessExecutorResult.class);
        lenient().when(okResult.getRc()).thenReturn(0);
        lenient().when(okResult.getMessages()).thenReturn("10.05.1");

        ProcessExecutorResult gsResult = mock(ProcessExecutorResult.class);
        lenient().when(gsResult.getRc()).thenReturn(gsConvertRc);
        lenient().when(gsResult.getMessages()).thenReturn("gs output");

        lenient()
                .when(executor.runCommandWithOutputHandling(any(List.class)))
                .thenAnswer(
                        invocation -> {
                            List<String> command = invocation.getArgument(0);
                            // The real ghostscript conversion command contains -sOutputFile=...
                            String outFileArg =
                                    command.stream()
                                            .filter(a -> a.startsWith("-sOutputFile="))
                                            .findFirst()
                                            .orElse(null);
                            if (outFileArg != null) {
                                Path out = Path.of(outFileArg.substring("-sOutputFile=".length()));
                                if (gsConvertRc == 0) {
                                    boolean pdfx = command.stream().anyMatch(a -> a.startsWith("-dPDFX"));
                                    Files.write(out, pdfx ? pdfxPdfBytes() : simplePdfBytes());
                                }
                                return gsResult;
                            }
                            // Ghostscript copying out its CMYK profile for PDF/X
                            String profileArg =
                                    command.stream()
                                            .filter(a -> a.startsWith("-sOutPath="))
                                            .findFirst()
                                            .orElse(null);
                            if (profileArg != null) {
                                Files.write(
                                        Path.of(profileArg.substring("-sOutPath=".length())),
                                        new byte[] {1});
                                return okResult;
                            }
                            // qpdf normalize/clean writes its (last-arg) output file
                            if (command.contains("--normalize-content=y")) {
                                // qpdf produced file is the last argument
                                Path out = Path.of(command.getLast());
                                Files.write(out, simplePdfBytes());
                            }
                            return okResult;
                        });
        return executor;
    }

    private TempFile managedTempFile() throws IOException {
        File f = Files.createTempFile(tempDir, "managed", ".pdf").toFile();
        TempFile tf = mock(TempFile.class);
        lenient().when(tf.getFile()).thenReturn(f);
        lenient().when(tf.getPath()).thenReturn(f.toPath());
        return tf;
    }

    @Nested
    @DisplayName("isGhostscriptAvailable")
    class GhostscriptAvailability {

        @Test
        @DisplayName("true when gs --version returns rc 0")
        void availableWhenRcZero() throws Exception {
            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                wireProcessExecutor(pe, 0);
                boolean available = invokeInstance(newController(), "isGhostscriptAvailable");
                assertThat(available).isTrue();
            }
        }

        @Test
        @DisplayName("false when probe throws")
        void unavailableWhenThrows() throws Exception {
            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                ProcessExecutor executor = Mockito.mock(ProcessExecutor.class);
                pe.when(() -> ProcessExecutor.getInstance(any(ProcessExecutor.Processes.class)))
                        .thenReturn(executor);
                when(executor.runCommandWithOutputHandling(any(List.class)))
                        .thenThrow(new IOException("gs missing"));

                boolean available = invokeInstance(newController(), "isGhostscriptAvailable");
                assertThat(available).isFalse();
            }
        }
    }

    @Nested
    @DisplayName("handlePdfAConversion via pdfToPdfA endpoint")
    class PdfAConversion {

        @Test
        @DisplayName("Ghostscript success path returns the produced PDF/A-2b file")
        void ghostscriptSuccess() throws Exception {
            TempFile managed = managedTempFile();
            when(tempFileManager.createManagedTempFile(anyString())).thenReturn(managed);

            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfa-2b");

            ResponseEntity<Resource> expected = streamingOk("ok".getBytes());

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class);
                    MockedStatic<WebResponseUtils> wr =
                            Mockito.mockStatic(WebResponseUtils.class)) {
                wireProcessExecutor(pe, 0);
                wr.when(
                                () ->
                                        WebResponseUtils.pdfFileToWebResponse(
                                                any(TempFile.class), anyString()))
                        .thenReturn(expected);

                ResponseEntity<Resource> response = newController().pdfToPdfA(request);

                assertThat(response).isSameAs(expected);
                wr.verify(
                        () ->
                                WebResponseUtils.pdfFileToWebResponse(
                                        any(TempFile.class),
                                        org.mockito.ArgumentMatchers.contains("_PDFA-2b.pdf")));
            }
        }

        @Test
        @DisplayName("PDF/A-1b exercises the part-1 CIDSet/qpdf branch and succeeds")
        void pdfA1Success() throws Exception {
            TempFile managed = managedTempFile();
            when(tempFileManager.createManagedTempFile(anyString())).thenReturn(managed);

            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfa-1");

            ResponseEntity<Resource> expected = streamingOk("ok".getBytes());

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class);
                    MockedStatic<WebResponseUtils> wr =
                            Mockito.mockStatic(WebResponseUtils.class)) {
                wireProcessExecutor(pe, 0);
                wr.when(
                                () ->
                                        WebResponseUtils.pdfFileToWebResponse(
                                                any(TempFile.class), anyString()))
                        .thenReturn(expected);

                ResponseEntity<Resource> response = newController().pdfToPdfA(request);
                assertThat(response).isSameAs(expected);
            }
        }

        @Test
        @DisplayName("strict mode runs VeraPDF and a compliant result still returns the file")
        void strictCompliantSucceeds() throws Exception {
            TempFile managed = managedTempFile();
            when(tempFileManager.createManagedTempFile(anyString())).thenReturn(managed);

            scripta.software.core.model.api.security.PDFVerificationResult ok =
                    new scripta.software.core.model.api.security.PDFVerificationResult();
            ok.setCompliant(true);
            ok.setStandard("2b");
            ok.setComplianceSummary("PDF/A-2b compliant");
            when(veraPDFService.validatePDF(any())).thenReturn(List.of(ok));

            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfa-2b");
            request.setStrict(true);

            ResponseEntity<Resource> expected = streamingOk("ok".getBytes());

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class);
                    MockedStatic<WebResponseUtils> wr =
                            Mockito.mockStatic(WebResponseUtils.class)) {
                wireProcessExecutor(pe, 0);
                wr.when(
                                () ->
                                        WebResponseUtils.pdfFileToWebResponse(
                                                any(TempFile.class), anyString()))
                        .thenReturn(expected);

                ResponseEntity<Resource> response = newController().pdfToPdfA(request);

                assertThat(response).isSameAs(expected);
                Mockito.verify(veraPDFService).validatePDF(any());
            }
        }
    }

    @Nested
    @DisplayName("handlePdfXConversion via pdfToPdfA endpoint")
    class PdfXConversion {

        @Test
        @DisplayName("Ghostscript success path returns the produced PDF/X file")
        void pdfXSuccess() throws Exception {
            TempFile managed = managedTempFile();
            when(tempFileManager.createManagedTempFile(anyString())).thenReturn(managed);

            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfx");

            ResponseEntity<Resource> expected = streamingOk("ok".getBytes());

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class);
                    MockedStatic<WebResponseUtils> wr =
                            Mockito.mockStatic(WebResponseUtils.class)) {
                wireProcessExecutor(pe, 0);
                wr.when(
                                () ->
                                        WebResponseUtils.pdfFileToWebResponse(
                                                any(TempFile.class), anyString()))
                        .thenReturn(expected);

                ResponseEntity<Resource> response = newController().pdfToPdfA(request);

                assertThat(response).isSameAs(expected);
                wr.verify(
                        () ->
                                WebResponseUtils.pdfFileToWebResponse(
                                        any(TempFile.class),
                                        org.mockito.ArgumentMatchers.contains("_PDFX-3.pdf")));
            }
        }

        @Test
        @DisplayName(
                "PDF/X with Ghostscript unavailable says the tool is missing, not that conversion failed")
        void pdfXNoGhostscript() throws Exception {
            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfx");

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                // gs --version returns non-zero -> not available
                wireProcessExecutor(pe, 0);
                ProcessExecutor executor =
                        ProcessExecutor.getInstance(ProcessExecutor.Processes.GHOSTSCRIPT);
                ProcessExecutorResult notAvail = mock(ProcessExecutorResult.class);
                when(notAvail.getRc()).thenReturn(127);
                when(executor.runCommandWithOutputHandling(any(List.class))).thenReturn(notAvail);

                assertThatThrownBy(() -> newController().pdfToPdfA(request))
                        .isInstanceOf(ExceptionUtils.ToolRequiredException.class);
            }
        }
        @Test
        @DisplayName("PDF/X-4 on a Ghostscript older than 10.05 says which version it needs")
        void pdfX4NeedsNewGhostscript() throws Exception {
            PdfToPdfARequest request = new PdfToPdfARequest();
            request.setFileInput(pdfFile());
            request.setOutputFormat("pdfx-4");

            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                ProcessExecutor executor = wireProcessExecutor(pe, 0);
                ProcessExecutorResult old = mock(ProcessExecutorResult.class);
                when(old.getRc()).thenReturn(0);
                when(old.getMessages()).thenReturn("10.02.1");
                when(executor.runCommandWithOutputHandling(List.of("gs", "--version")))
                        .thenReturn(old);

                assertThatThrownBy(() -> newController().pdfToPdfA(request))
                        .isInstanceOf(ResponseStatusException.class)
                        .hasMessageContaining("10.05");
            }
        }
    }

    @Nested
    @DisplayName("convertPDDocumentToPDFA")
    class ConvertDocument {

        @Test
        @DisplayName("Ghostscript success returns converted bytes")
        void documentConversionSuccess() throws Exception {
            try (PDDocument document = simplePdf();
                    MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                wireProcessExecutor(pe, 0);

                byte[] converted = newController().convertPDDocumentToPDFA(document, "pdfa-2b");

                assertThat(converted).isNotNull();
                assertThat(converted.length).isGreaterThan(0);
            }
        }
    }

    @Nested
    @DisplayName("Ghostscript command builders")
    class CommandBuilders {

        @Test
        @DisplayName("buildGhostscriptCommand wires PDF/A part, devices and IO files")
        void buildsPdfACommand() throws Exception {
            Path workingDir = Files.createDirectories(tempDir.resolve("gs"));
            Path input = Files.write(workingDir.resolve("in.pdf"), simplePdfBytes());
            Path output = workingDir.resolve("out.pdf");
            Path rgb = Files.write(workingDir.resolve("rgb.icc"), new byte[] {1});
            Path gray = Files.write(workingDir.resolve("gray.icc"), new byte[] {1});
            Path defFile = Files.write(workingDir.resolve("def.ps"), new byte[] {1});

            Object colorProfiles = newColorProfiles(rgb, gray);
            Object profile = resolvePdfaProfile("pdfa-1");

            Method m =
                    ConvertPDFToPDFA.class.getDeclaredMethod(
                            "buildGhostscriptCommand",
                            Path.class,
                            Path.class,
                            colorProfiles.getClass(),
                            Path.class,
                            profile.getClass(),
                            Path.class);
            m.setAccessible(true);
            @SuppressWarnings("unchecked")
            List<String> command =
                    (List<String>)
                            m.invoke(
                                    null,
                                    input,
                                    output,
                                    colorProfiles,
                                    workingDir,
                                    profile,
                                    defFile);

            assertThat(command).isNotEmpty();
            assertThat(command.get(0)).isEqualTo("gs");
            assertThat(command).contains("-dPDFA=1", "-sDEVICE=pdfwrite", "-dEmbedAllFonts=true");
            assertThat(command).anyMatch(a -> a.startsWith("-sOutputFile="));
        }

        @Test
        @DisplayName("createPdfaDefFile writes a PDFA_def.ps with the profile title")
        void createsPdfaDef() throws Exception {
            Path workingDir = Files.createDirectories(tempDir.resolve("def"));
            Path rgb = Files.write(workingDir.resolve("rgb.icc"), new byte[] {1});
            Path gray = Files.write(workingDir.resolve("gray.icc"), new byte[] {1});

            Object colorProfiles = newColorProfiles(rgb, gray);
            Object profile = resolvePdfaProfile("pdfa-2b");

            Method m =
                    ConvertPDFToPDFA.class.getDeclaredMethod(
                            "createPdfaDefFile",
                            Path.class,
                            colorProfiles.getClass(),
                            profile.getClass());
            m.setAccessible(true);
            Path defFile = (Path) m.invoke(null, workingDir, colorProfiles, profile);

            assertThat(defFile).exists();
            String content = Files.readString(defFile);
            assertThat(content).contains("PDF/A-2b");
            assertThat(content).contains("OutputIntent");
        }

        @Test
        @DisplayName("prepareColorProfiles copies the sRGB icc and writes a gray profile")
        void preparesColorProfiles() throws Exception {
            Path workingDir = Files.createDirectories(tempDir.resolve("colors"));
            Object colorProfiles =
                    invokeInstance(newController(), "prepareColorProfiles", workingDir);
            assertThat(colorProfiles).isNotNull();

            Method rgbAccessor = colorProfiles.getClass().getDeclaredMethod("rgb");
            rgbAccessor.setAccessible(true);
            Path rgb = (Path) rgbAccessor.invoke(colorProfiles);
            assertThat(rgb).exists();
            assertThat(Files.size(rgb)).isGreaterThan(0L);
        }

        private Object newColorProfiles(Path rgb, Path gray) throws Exception {
            Class<?> recordClass = null;
            for (Class<?> inner : ConvertPDFToPDFA.class.getDeclaredClasses()) {
                if (inner.getSimpleName().equals("ColorProfiles")) {
                    recordClass = inner;
                }
            }
            var ctor = recordClass.getDeclaredConstructor(Path.class, Path.class);
            ctor.setAccessible(true);
            return ctor.newInstance(rgb, gray);
        }
    }

    @Nested
    @DisplayName("qpdf helpers")
    class QpdfHelpers {

        @Test
        @DisplayName("normalizePdfWithQpdf returns null when qpdf is unavailable")
        void normalizeUnavailable() throws Exception {
            Path input = Files.write(tempDir.resolve("n.pdf"), simplePdfBytes());
            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                ProcessExecutor executor = Mockito.mock(ProcessExecutor.class);
                pe.when(() -> ProcessExecutor.getInstance(any(ProcessExecutor.Processes.class)))
                        .thenReturn(executor);
                ProcessExecutorResult notAvail = mock(ProcessExecutorResult.class);
                when(notAvail.getRc()).thenReturn(1);
                when(executor.runCommandWithOutputHandling(any(List.class))).thenReturn(notAvail);

                Path result = invokeInstance(newController(), "normalizePdfWithQpdf", input);
                assertThat(result).isNull();
            }
        }

        @Test
        @DisplayName("cleanCidSetWithQpdf returns null on exception")
        void cleanCidSetThrows() throws Exception {
            Path input = Files.write(tempDir.resolve("c.pdf"), simplePdfBytes());
            try (MockedStatic<ProcessExecutor> pe = Mockito.mockStatic(ProcessExecutor.class)) {
                ProcessExecutor executor = Mockito.mock(ProcessExecutor.class);
                pe.when(() -> ProcessExecutor.getInstance(any(ProcessExecutor.Processes.class)))
                        .thenReturn(executor);
                when(executor.runCommandWithOutputHandling(any(List.class)))
                        .thenThrow(new IOException("qpdf boom"));

                Path result = invokeInstance(newController(), "cleanCidSetWithQpdf", input);
                assertThat(result).isNull();
            }
        }
    }
}
