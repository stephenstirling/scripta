package scripta.software.core.controller.api.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import scripta.software.common.util.TempFileManager;

import tools.jackson.databind.ObjectMapper;

/** The pipeline engine must never run on the desktop bundle, where work would go unmetered. */
class PipelineDesktopExclusionTest {

    private static final String TAURI_PROP = "SCRIPTA_TAURI_MODE";

    private final ApplicationContextRunner runner =
            new ApplicationContextRunner()
                    .withUserConfiguration(PipelineDependencies.class, PipelineController.class);

    @Test
    void routeIsAbsentInTheDesktopBundle() {
        runner.withPropertyValues(TAURI_PROP + "=true")
                .run(
                        context ->
                                assertThat(context)
                                        .hasNotFailed()
                                        .doesNotHaveBean(PipelineController.class));
    }

    @Test
    void routeWiresOnAServer() {
        // Absent property is the server case, so the guard must not fail closed.
        runner.run(
                context ->
                        assertThat(context).hasNotFailed().hasSingleBean(PipelineController.class));
    }

    @Test
    void anExplicitlyFalsePropertyStillWiresOnAServer() {
        runner.withPropertyValues(TAURI_PROP + "=false")
                .run(
                        context ->
                                assertThat(context)
                                        .hasNotFailed()
                                        .hasSingleBean(PipelineController.class));
    }

    @Configuration(proxyBeanMethods = false)
    static class PipelineDependencies {

        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        PipelineProcessor pipelineProcessor() {
            return mock(PipelineProcessor.class);
        }

        @Bean
        TempFileManager tempFileManager() {
            return mock(TempFileManager.class);
        }
    }
}
