package scripta.software.core.controller.api;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;

import io.swagger.v3.oas.annotations.Hidden;

import lombok.RequiredArgsConstructor;

import scripta.software.common.annotations.api.SettingsApi;
import scripta.software.core.config.EndpointConfiguration;

@SettingsApi
@RequiredArgsConstructor
@Hidden
public class SettingsController {

    private final EndpointConfiguration endpointConfiguration;

    @GetMapping("/get-endpoints-status")
    @Hidden
    public ResponseEntity<Map<String, Boolean>> getDisabledEndpoints() {
        return ResponseEntity.ok(endpointConfiguration.getEndpointStatuses());
    }
}
