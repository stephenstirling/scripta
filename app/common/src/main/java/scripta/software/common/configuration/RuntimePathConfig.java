package scripta.software.common.configuration;

import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

import org.apache.commons.lang3.StringUtils;
import org.springframework.context.annotation.Configuration;

import lombok.Getter;
import lombok.extern.slf4j.Slf4j;

import scripta.software.common.model.ApplicationProperties;
import scripta.software.common.model.ApplicationProperties.CustomPaths;
import scripta.software.common.model.ApplicationProperties.CustomPaths.Operations;
import scripta.software.common.model.ApplicationProperties.CustomPaths.Pipeline;
import scripta.software.common.model.ApplicationProperties.System;
import scripta.software.common.util.BundledTools;
import scripta.software.common.util.ProcessExecutor;
import scripta.software.common.util.UnoServerPool;

@Slf4j
@Configuration
@Getter
public class RuntimePathConfig {
    private final ApplicationProperties properties;
    private final String basePath;

    // Operation paths
    private final String weasyPrintPath;
    private final String unoConvertPath;
    private final String calibrePath;
    private final String ocrMyPdfPath;
    private final String sOfficePath;

    /** Bundled {@code tesseract.exe} when the package ships one, else the bare command name. */
    private final String tesseractPath;

    // Tesseract data path
    private final String tessDataPath;

    /** Sibling of {@link #tessDataPath} holding the slower, more accurate "best" models. */
    private final String tessDataBestPath;

    // Auto Form Detection model directory
    private final String formDetectionModelPath;

    private final List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> unoServerEndpoints;

    // Pipeline paths
    private final String pipelineDefaultWebUiConfigs;
    private final String pipelinePath;

    public RuntimePathConfig(ApplicationProperties properties) {
        this.properties = properties;
        this.basePath = InstallationPathConfig.getPath();

        System system = properties.getSystem();
        CustomPaths customPaths = system.getCustomPaths();

        Pipeline pipeline = customPaths.getPipeline();

        this.pipelinePath =
                resolvePath(
                        Path.of(basePath, "pipeline").toString(),
                        pipeline != null ? pipeline.getPipelineDir() : null);
        String defaultWebUIConfigs = Path.of(this.pipelinePath, "defaultWebUIConfigs").toString();

        this.pipelineDefaultWebUiConfigs =
                resolvePath(
                        defaultWebUIConfigs,
                        pipeline != null ? pipeline.getWebUIConfigsDir() : null);

        boolean isDocker = isRunningInDocker();

        // Initialize Operation paths
        String defaultWeasyPrintPath = isDocker ? "/opt/venv/bin/weasyprint" : "weasyprint";
        String defaultUnoConvertPath = isDocker ? "/usr/local/bin/unoconvert" : "unoconvert";
        String defaultCalibrePath = isDocker ? "/opt/calibre/ebook-convert" : "ebook-convert";
        String defaultOcrMyPdfPath = isDocker ? "/opt/venv/bin/ocrmypdf" : "ocrmypdf";
        String defaultSOfficePath = isDocker ? "/usr/bin/soffice" : "soffice";

        Operations operations = customPaths.getOperations();
        this.weasyPrintPath =
                resolvePath(
                        defaultWeasyPrintPath,
                        operations != null ? operations.getWeasyprint() : null);
        this.unoConvertPath =
                resolvePath(
                        defaultUnoConvertPath,
                        operations != null ? operations.getUnoconvert() : null);
        this.calibrePath =
                resolvePath(
                        defaultCalibrePath, operations != null ? operations.getCalibre() : null);
        this.ocrMyPdfPath =
                resolvePath(
                        defaultOcrMyPdfPath, operations != null ? operations.getOcrmypdf() : null);
        this.sOfficePath =
                resolvePath(
                        defaultSOfficePath, operations != null ? operations.getSoffice() : null);

        Path bundledTesseractDir = bundledToolDir("tesseract");
        Path bundledTesseractExe =
                bundledTesseractDir == null ? null : bundledTesseractDir.resolve("tesseract.exe");
        boolean hasBundledTesseract =
                bundledTesseractExe != null && Files.isRegularFile(bundledTesseractExe);
        this.tesseractPath =
                hasBundledTesseract ? bundledTesseractExe.toString() : "tesseract";

        // Initialize Tesseract data path
        // Priority: config setting > TESSDATA_PREFIX env var > bundled tessdata > default path
        String tessPath = system.getTessdataDir();
        String tessdataPrefix = java.lang.System.getenv("TESSDATA_PREFIX");
        String defaultPath = "/usr/share/tesseract-ocr/5/tessdata";

        if (tessPath != null && !tessPath.isEmpty()) {
            this.tessDataPath = tessPath;
        } else if (tessdataPrefix != null && !tessdataPrefix.isEmpty()) {
            this.tessDataPath = tessdataPrefix;
        } else if (hasBundledTesseract) {
            this.tessDataPath = bundledTesseractDir.resolve("tessdata").toString();
        } else {
            this.tessDataPath = defaultPath;
        }

        log.info("Using Tesseract data path: {}", this.tessDataPath);

        this.tessDataBestPath =
                Path.of(this.tessDataPath)
                        .resolveSibling(Path.of(this.tessDataPath).getFileName() + "_best")
                        .toString();

        // Auto Form Detection model directory (kept under <configs> so it survives
        // restarts/updates)
        String configuredModelDir =
                properties.getFormDetection() != null
                        ? properties.getFormDetection().getModelDir()
                        : null;
        this.formDetectionModelPath =
                StringUtils.isNotBlank(configuredModelDir)
                        ? configuredModelDir
                        : Path.of(
                                        InstallationPathConfig.getConfigPath(),
                                        "models",
                                        "form-detection")
                                .toString();
        log.info("Using Auto Form Detection model path: {}", this.formDetectionModelPath);

        ApplicationProperties.ProcessExecutor processExecutor = properties.getProcessExecutor();
        int libreOfficeLimit = 1;
        if (processExecutor != null && processExecutor.getSessionLimit() != null) {
            libreOfficeLimit = processExecutor.getSessionLimit().getLibreOfficeSessionLimit();
        }
        this.unoServerEndpoints = buildUnoServerEndpoints(processExecutor, libreOfficeLimit);
        ProcessExecutor.setUnoServerPool(new UnoServerPool(this.unoServerEndpoints));

        ApplicationProperties.TempFileManagement tempFiles = system.getTempFileManagement();
        if (tempFiles != null) {
            ProcessExecutor.setLibreOfficeWorkRoots(
                    Arrays.asList(tempFiles.getBaseTmpDir(), tempFiles.getLibreofficeDir()));
        }
    }

    private String resolvePath(String defaultPath, String customPath) {
        return StringUtils.isNotBlank(customPath) ? customPath : defaultPath;
    }

    private boolean isRunningInDocker() {
        return Files.exists(Path.of("/.dockerenv"));
    }

    private List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> buildUnoServerEndpoints(
            ApplicationProperties.ProcessExecutor processExecutor, int sessionLimit) {
        if (processExecutor == null) {
            log.warn("ProcessExecutor config missing; defaulting to a single UNO endpoint.");
            return Collections.singletonList(
                    new ApplicationProperties.ProcessExecutor.UnoServerEndpoint());
        }
        if (!processExecutor.isAutoUnoServer()) {
            List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> configured =
                    sanitizeUnoServerEndpoints(processExecutor.getUnoServerEndpoints());
            if (!configured.isEmpty()) {
                // Warn if manual endpoint count doesn't match sessionLimit
                if (configured.size() != sessionLimit) {
                    log.warn(
                            "Manual UNO endpoint count ({}) differs from libreOfficeSessionLimit ({}). "
                                    + "Concurrency will be limited by endpoint count, not sessionLimit.",
                            configured.size(),
                            sessionLimit);
                }
                return configured;
            }
            log.warn(
                    "autoUnoServer disabled but no unoServerEndpoints configured; defaulting to 127.0.0.1:2003.");
            return Collections.singletonList(
                    new ApplicationProperties.ProcessExecutor.UnoServerEndpoint());
        }
        // Only the Docker image starts local unoservers. The desktop package bundles none, so
        // pointing at 127.0.0.1:2003 made every Office conversion wait 15 s before LibreOffice ran.
        if (BundledTools.root() != null) {
            log.info("Bundled tools in use, which start no unoserver; LibreOffice runs directly.");
            return Collections.emptyList();
        }
        int count = sessionLimit > 0 ? sessionLimit : 1;
        return buildAutoUnoServerEndpoints(count);
    }

    private List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint>
            buildAutoUnoServerEndpoints(int count) {
        List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> endpoints = new ArrayList<>();
        int basePort = 2003;
        for (int i = 0; i < count; i++) {
            ApplicationProperties.ProcessExecutor.UnoServerEndpoint endpoint =
                    new ApplicationProperties.ProcessExecutor.UnoServerEndpoint();
            endpoint.setHost("127.0.0.1");
            endpoint.setPort(basePort + (i * 2));
            endpoints.add(endpoint);
        }
        return endpoints;
    }

    private List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint>
            sanitizeUnoServerEndpoints(
                    List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> endpoints) {
        if (endpoints == null || endpoints.isEmpty()) {
            return Collections.emptyList();
        }
        List<ApplicationProperties.ProcessExecutor.UnoServerEndpoint> sanitized = new ArrayList<>();
        for (ApplicationProperties.ProcessExecutor.UnoServerEndpoint endpoint : endpoints) {
            if (endpoint == null) {
                continue;
            }
            String host = endpoint.getHost();
            int port = endpoint.getPort();
            if (host == null || host.isBlank() || port <= 0) {
                continue;
            }
            sanitized.add(endpoint);
        }
        return sanitized;
    }

    /**
     * Folder of a tool shipped inside the Windows package, or null when the app is not running from
     * one. The packaged launcher passes {@code -Dscripta.tools-path}; it cannot extend PATH, so
     * bundled tools are called by absolute path instead.
     */
    private static Path bundledToolDir(String tool) {
        String toolsPath = java.lang.System.getProperty("scripta.tools-path");
        if (toolsPath == null || toolsPath.isBlank()) {
            return null;
        }
        try {
            Path dir = Path.of(toolsPath).resolve(tool).normalize();
            return Files.isDirectory(dir) ? dir : null;
        } catch (InvalidPathException e) {
            return null;
        }
    }
}
