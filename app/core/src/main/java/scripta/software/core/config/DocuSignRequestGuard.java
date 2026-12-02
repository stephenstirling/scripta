package scripta.software.core.config;

import java.io.IOException;
import java.util.Locale;
import java.util.Set;

import org.springframework.http.MediaType;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import scripta.software.core.controller.api.misc.DocuSignController;

/**
 * Protects the DocuSign endpoints from cross-site request forgery. This build has no sign-in, so a
 * web page the user visits could otherwise make their browser post a form to a local Scripta and,
 * for example, send a document for signature from their DocuSign account. A multipart form post
 * needs no CORS preflight, but a custom request header does, and without CORS access the preflight
 * fails. So every request that changes something must carry {@value #HEADER}, which only the
 * app's own code adds. Reads, and the redirect back from DocuSign, are not changes and pass.
 *
 * <p>It matches on the controller that handles the request, not on the URL, so it can't be
 * sidestepped by how the path is written or prefixed.
 */
public class DocuSignRequestGuard implements HandlerInterceptor {

    /** The header the app adds to its changing DocuSign requests. */
    public static final String HEADER = "X-Requested-With";

    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

    @Override
    public boolean preHandle(
            HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        if (!isDocuSignHandler(handler)
                || SAFE_METHODS.contains(request.getMethod().toUpperCase(Locale.ROOT))) {
            return true;
        }
        String value = request.getHeader(HEADER);
        if (value != null && !value.isBlank()) {
            return true;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        // Same shape as the controller's own errors, so the app shows the message.
        response.getWriter()
                .write("{\"message\":\"This request must come from the Scripta app.\"}");
        return false;
    }

    private static boolean isDocuSignHandler(Object handler) {
        return handler instanceof HandlerMethod method
                && DocuSignController.class.isAssignableFrom(method.getBeanType());
    }
}
