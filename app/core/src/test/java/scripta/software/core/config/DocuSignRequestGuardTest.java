package scripta.software.core.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.method.HandlerMethod;

import scripta.software.core.controller.api.misc.DocuSignController;

@DisplayName("DocuSignRequestGuard")
class DocuSignRequestGuardTest {

    private DocuSignRequestGuard guard;
    private HandlerMethod docuSignHandler;
    private MockHttpServletResponse response;

    @BeforeEach
    void setUp() throws Exception {
        guard = new DocuSignRequestGuard();
        docuSignHandler =
                new HandlerMethod(
                        new DocuSignController(null, null),
                        DocuSignController.class.getMethod("disconnect"));
        response = new MockHttpServletResponse();
    }

    private boolean allows(String method, String header, Object handler) throws Exception {
        MockHttpServletRequest request =
                new MockHttpServletRequest(method, "/api/v1/docusign/send");
        if (header != null) {
            request.addHeader(DocuSignRequestGuard.HEADER, header);
        }
        return guard.preHandle(request, response, handler);
    }

    @ParameterizedTest(name = "{0} without the header is rejected")
    @ValueSource(strings = {"POST", "PUT", "DELETE", "PATCH"})
    @DisplayName("Requests that change something need the header")
    void changingRequestsWithoutTheHeaderAreRejected(String method) throws Exception {
        assertThat(allows(method, null, docuSignHandler)).isFalse();

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentType()).startsWith("application/json");
        assertThat(response.getContentAsString()).contains("\"message\"");
    }

    @Test
    @DisplayName("A blank header does not count")
    void blankHeaderIsRejected() throws Exception {
        assertThat(allows("POST", "  ", docuSignHandler)).isFalse();
        assertThat(response.getStatus()).isEqualTo(403);
    }

    @ParameterizedTest(name = "{0} with the header goes through")
    @ValueSource(strings = {"POST", "PUT", "DELETE"})
    @DisplayName("Requests that carry the header are allowed")
    void changingRequestsWithTheHeaderAreAllowed(String method) throws Exception {
        assertThat(allows(method, "XMLHttpRequest", docuSignHandler)).isTrue();
        assertThat(response.getStatus()).isEqualTo(200);
    }

    @ParameterizedTest(name = "{0} needs no header")
    @ValueSource(strings = {"GET", "HEAD", "OPTIONS", "get"})
    @DisplayName("Reads, preflights and the DocuSign redirect pass without the header")
    void safeMethodsPass(String method) throws Exception {
        assertThat(allows(method, null, docuSignHandler)).isTrue();
    }

    @Test
    @DisplayName("Other controllers and non-controller handlers are left alone")
    void otherHandlersAreUnaffected() throws Exception {
        Method toString = Object.class.getMethod("toString");
        HandlerMethod other = new HandlerMethod(new Object(), toString);

        assertThat(allows("POST", null, other)).isTrue();
        assertThat(allows("POST", null, "a static resource handler")).isTrue();
    }
}
