package scripta.software.core.controller.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

class StatusControllerTest {

    private final StatusController controller = new StatusController();

    @Test
    void getStatus_returnsUpAndVersion() {
        ResponseEntity<Map<String, String>> response = controller.getStatus();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        Map<String, String> body = response.getBody();
        assertNotNull(body);
        assertEquals("UP", body.get("status"));
        // The version may be null outside a packaged jar, but the key is always there.
        assertTrue(body.containsKey("version"));
    }

    @Test
    void getHealth_mirrorsStatus() {
        ResponseEntity<Map<String, String>> response = controller.getHealth();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("UP", response.getBody().get("status"));
    }
}
