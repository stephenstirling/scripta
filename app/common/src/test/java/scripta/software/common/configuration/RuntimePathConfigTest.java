package scripta.software.common.configuration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import scripta.software.common.model.ApplicationProperties;
import scripta.software.common.model.ApplicationProperties.CustomPaths.Operations;
import scripta.software.common.model.ApplicationProperties.CustomPaths.Pipeline;
import scripta.software.common.model.ApplicationProperties.ProcessExecutor.UnoServerEndpoint;
import scripta.software.common.util.BundledTools;
import scripta.software.common.util.UnoServerPool;

/**
 * Unit tests for {@link RuntimePathConfig}. All of the resolution logic lives in the constructor,
 * so each test builds a real {@link ApplicationProperties} (a plain @Data POJO with sensible
 * defaults), constructs the config, and asserts on the exposed getters.
 */
class RuntimePathConfigTest {

    /** The base path the production code derives from {@link InstallationPathConfig#getPath()}. */
    private static final String BASE_PATH = InstallationPathConfig.getPath();

    private static ApplicationProperties newProperties() {
        return new ApplicationProperties();
    }

    private static RuntimePathConfig build(ApplicationProperties properties) {
        return new RuntimePathConfig(properties);
    }

    @Nested
    @DisplayName("Pipeline directory resolution")
    class PipelinePaths {

        @Test
        @DisplayName("Defaults to <basePath>/pipeline and derived sub-folders")
        void defaultPipelinePaths() {
            RuntimePathConfig config = build(newProperties());

            String expectedPipeline = Path.of(BASE_PATH, "pipeline").toString();
            assertEquals(expectedPipeline, config.getPipelinePath());
            assertEquals(
                    Path.of(expectedPipeline, "defaultWebUIConfigs").toString(),
                    config.getPipelineDefaultWebUiConfigs());
        }

        @Test
        @DisplayName("Custom pipelineDir overrides the default pipeline path")
        void customPipelineDir() {
            ApplicationProperties properties = newProperties();
            Pipeline pipeline = properties.getSystem().getCustomPaths().getPipeline();
            pipeline.setPipelineDir("/custom/pipeline");

            RuntimePathConfig config = build(properties);

            assertEquals("/custom/pipeline", config.getPipelinePath());
            // Sub-folders are derived from the (already-resolved) custom pipeline path.
            assertEquals(
                    Path.of("/custom/pipeline", "defaultWebUIConfigs").toString(),
                    config.getPipelineDefaultWebUiConfigs());
        }

        @Test
        @DisplayName("Blank pipelineDir falls back to the default")
        void blankPipelineDirFallsBackToDefault() {
            ApplicationProperties properties = newProperties();
            properties.getSystem().getCustomPaths().getPipeline().setPipelineDir("   ");

            RuntimePathConfig config = build(properties);

            assertEquals(Path.of(BASE_PATH, "pipeline").toString(), config.getPipelinePath());
        }

        @Test
        @DisplayName("Custom webUI configs dir overrides the default")
        void customWebUiDir() {
            ApplicationProperties properties = newProperties();
            Pipeline pipeline = properties.getSystem().getCustomPaths().getPipeline();
            pipeline.setWebUIConfigsDir("/custom/webui");

            RuntimePathConfig config = build(properties);

            assertEquals("/custom/webui", config.getPipelineDefaultWebUiConfigs());
        }
    }

    @Nested
    @DisplayName("Operation tool path resolution")
    class OperationPaths {

        @Test
        @DisplayName("Defaults to bare command names when not running in Docker")
        void defaultOperationPaths() {
            // The test host has no /.dockerenv, so the non-docker defaults apply.
            RuntimePathConfig config = build(newProperties());

            assertEquals("weasyprint", config.getWeasyPrintPath());
            assertEquals("unoconvert", config.getUnoConvertPath());
            assertEquals("ebook-convert", config.getCalibrePath());
            assertEquals("ocrmypdf", config.getOcrMyPdfPath());
            assertEquals("soffice", config.getSOfficePath());
        }

        @Test
        @DisplayName("Custom operation paths override the defaults")
        void customOperationPaths() {
            ApplicationProperties properties = newProperties();
            Operations operations = properties.getSystem().getCustomPaths().getOperations();
            operations.setWeasyprint("/opt/custom/weasyprint");
            operations.setUnoconvert("/opt/custom/unoconvert");
            operations.setCalibre("/opt/custom/ebook-convert");
            operations.setOcrmypdf("/opt/custom/ocrmypdf");
            operations.setSoffice("/opt/custom/soffice");

            RuntimePathConfig config = build(properties);

            assertEquals("/opt/custom/weasyprint", config.getWeasyPrintPath());
            assertEquals("/opt/custom/unoconvert", config.getUnoConvertPath());
            assertEquals("/opt/custom/ebook-convert", config.getCalibrePath());
            assertEquals("/opt/custom/ocrmypdf", config.getOcrMyPdfPath());
            assertEquals("/opt/custom/soffice", config.getSOfficePath());
        }

        @Test
        @DisplayName("Blank custom operation path falls back to the default")
        void blankOperationPathFallsBack() {
            ApplicationProperties properties = newProperties();
            properties.getSystem().getCustomPaths().getOperations().setWeasyprint("   ");

            RuntimePathConfig config = build(properties);

            assertEquals("weasyprint", config.getWeasyPrintPath());
        }

        @Test
        @DisplayName("A single custom path leaves the other operation paths at defaults")
        void partialOperationOverride() {
            ApplicationProperties properties = newProperties();
            properties
                    .getSystem()
                    .getCustomPaths()
                    .getOperations()
                    .setSoffice("/usr/local/soffice");

            RuntimePathConfig config = build(properties);

            assertEquals("/usr/local/soffice", config.getSOfficePath());
            assertEquals("weasyprint", config.getWeasyPrintPath());
            assertEquals("unoconvert", config.getUnoConvertPath());
        }
    }

    @Nested
    @DisplayName("Tesseract data path resolution")
    class TessdataPath {

        @Test
        @DisplayName("Explicit tessdataDir config wins over env var and default")
        void configuredTessdataDirWins() {
            ApplicationProperties properties = newProperties();
            properties.getSystem().setTessdataDir("/my/tessdata");

            RuntimePathConfig config = build(properties);

            // Config setting has the highest priority regardless of TESSDATA_PREFIX env state.
            assertEquals("/my/tessdata", config.getTessDataPath());
        }

        @Test
        @DisplayName("tessDataPath is never null even with no config")
        void tessDataPathNeverNull() {
            RuntimePathConfig config = build(newProperties());

            // With no config setting, the value comes from TESSDATA_PREFIX or the hard default,
            // either of which is non-null.
            assertNotNull(config.getTessDataPath());
            assertFalse(config.getTessDataPath().isEmpty());
        }
    }

    @Nested
    @DisplayName("UNO server endpoint resolution")
    class UnoServerEndpoints {

        @Test
        @DisplayName("Auto mode builds one endpoint when session limit is unset (defaults to 1)")
        void autoSingleEndpointByDefault() {
            // Default ApplicationProperties: autoUnoServer = true, libreOfficeSessionLimit = 0 ->
            // 1.
            RuntimePathConfig config = build(newProperties());

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(1, endpoints.size());
            assertEquals("127.0.0.1", endpoints.get(0).getHost());
            assertEquals(2003, endpoints.get(0).getPort());
        }

        @Test
        @DisplayName("Auto mode uses no endpoint in the desktop package, which starts no unoserver")
        void autoNoEndpointWithBundledTools(@TempDir Path tools) {
            String previous = System.getProperty(BundledTools.TOOLS_PATH_PROPERTY);
            System.setProperty(BundledTools.TOOLS_PATH_PROPERTY, tools.toString());
            try {
                assertTrue(build(newProperties()).getUnoServerEndpoints().isEmpty());
            } finally {
                if (previous == null) System.clearProperty(BundledTools.TOOLS_PATH_PROPERTY);
                else System.setProperty(BundledTools.TOOLS_PATH_PROPERTY, previous);
            }
        }

        @Test
        @DisplayName("Auto mode builds N endpoints on consecutive even ports")
        void autoMultipleEndpoints() {
            ApplicationProperties properties = newProperties();
            properties.getProcessExecutor().getSessionLimit().setLibreOfficeSessionLimit(3);

            RuntimePathConfig config = build(properties);

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(3, endpoints.size());
            assertEquals(2003, endpoints.get(0).getPort());
            assertEquals(2005, endpoints.get(1).getPort());
            assertEquals(2007, endpoints.get(2).getPort());
            for (UnoServerEndpoint endpoint : endpoints) {
                assertEquals("127.0.0.1", endpoint.getHost());
            }
        }

        @Test
        @DisplayName("Auto endpoints count as local, so conversions wake the on-demand pool")
        void autoEndpointsAreLocalForTheDemandManager() {
            RuntimePathConfig config = build(newProperties());

            UnoServerPool pool = new UnoServerPool(config.getUnoServerEndpoints());

            assertTrue(pool.hasLocalEndpoints());
        }

        @Test
        @DisplayName("Manual mode returns the configured (valid) endpoints")
        void manualEndpointsAreUsed() {
            ApplicationProperties properties = newProperties();
            ApplicationProperties.ProcessExecutor processExecutor = properties.getProcessExecutor();
            processExecutor.setAutoUnoServer(false);

            UnoServerEndpoint endpoint = new UnoServerEndpoint();
            endpoint.setHost("10.0.0.5");
            endpoint.setPort(4000);
            processExecutor.setUnoServerEndpoints(new ArrayList<>(Arrays.asList(endpoint)));

            RuntimePathConfig config = build(properties);

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(1, endpoints.size());
            assertEquals("10.0.0.5", endpoints.get(0).getHost());
            assertEquals(4000, endpoints.get(0).getPort());
        }

        @Test
        @DisplayName("Manual mode filters out endpoints with blank host or non-positive port")
        void manualEndpointsAreSanitized() {
            ApplicationProperties properties = newProperties();
            ApplicationProperties.ProcessExecutor processExecutor = properties.getProcessExecutor();
            processExecutor.setAutoUnoServer(false);

            UnoServerEndpoint valid = new UnoServerEndpoint();
            valid.setHost("192.168.1.10");
            valid.setPort(5000);

            UnoServerEndpoint blankHost = new UnoServerEndpoint();
            blankHost.setHost("   ");
            blankHost.setPort(5001);

            UnoServerEndpoint badPort = new UnoServerEndpoint();
            badPort.setHost("192.168.1.11");
            badPort.setPort(0);

            processExecutor.setUnoServerEndpoints(
                    new ArrayList<>(Arrays.asList(valid, blankHost, badPort)));

            RuntimePathConfig config = build(properties);

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(1, endpoints.size());
            assertEquals("192.168.1.10", endpoints.get(0).getHost());
            assertEquals(5000, endpoints.get(0).getPort());
        }

        @Test
        @DisplayName("Manual mode with no usable endpoints falls back to a single default endpoint")
        void manualModeNoEndpointsFallsBackToDefault() {
            ApplicationProperties properties = newProperties();
            ApplicationProperties.ProcessExecutor processExecutor = properties.getProcessExecutor();
            processExecutor.setAutoUnoServer(false);
            processExecutor.setUnoServerEndpoints(new ArrayList<>());

            RuntimePathConfig config = build(properties);

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(1, endpoints.size());
            assertEquals("127.0.0.1", endpoints.get(0).getHost());
            assertEquals(2003, endpoints.get(0).getPort());
        }

        @Test
        @DisplayName("Null processExecutor defaults to a single UNO endpoint")
        void nullProcessExecutorDefaultsToSingleEndpoint() {
            ApplicationProperties properties = newProperties();
            properties.setProcessExecutor(null);

            RuntimePathConfig config = build(properties);

            List<UnoServerEndpoint> endpoints = config.getUnoServerEndpoints();
            assertEquals(1, endpoints.size());
            assertEquals("127.0.0.1", endpoints.get(0).getHost());
            assertEquals(2003, endpoints.get(0).getPort());
        }
    }

    @Nested
    @DisplayName("General contract")
    class GeneralContract {

        @Test
        @DisplayName("getProperties returns the same instance passed to the constructor")
        void propertiesAccessorReturnsSameInstance() {
            ApplicationProperties properties = newProperties();

            RuntimePathConfig config = build(properties);

            assertSame(properties, config.getProperties());
        }

        @Test
        @DisplayName("basePath matches InstallationPathConfig.getPath()")
        void basePathMatchesInstallationPath() {
            RuntimePathConfig config = build(newProperties());

            assertEquals(BASE_PATH, config.getBasePath());
        }

        @Test
        @DisplayName("All resolved path getters are non-null")
        void allPathsNonNull() {
            RuntimePathConfig config = build(newProperties());

            assertNotNull(config.getPipelinePath());
            assertNotNull(config.getPipelineDefaultWebUiConfigs());
            assertNotNull(config.getWeasyPrintPath());
            assertNotNull(config.getUnoConvertPath());
            assertNotNull(config.getCalibrePath());
            assertNotNull(config.getOcrMyPdfPath());
            assertNotNull(config.getSOfficePath());
            assertNotNull(config.getTessDataPath());
            assertNotNull(config.getUnoServerEndpoints());
            assertTrue(config.getUnoServerEndpoints().size() >= 1);
        }
    }
}
