package org.jeecg.wcp.foundation;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Version-neutral operational endpoints; intentionally outside /api/v1. */
@RestController
public final class HealthController {
    @GetMapping("/health/live")
    public Map<String, String> live() {
        return Map.of("status", "UP");
    }

    @GetMapping("/health/ready")
    public ResponseEntity<Map<String, String>> ready() {
        // Fail closed until module-owned migration and first-loop dependencies
        // have been implemented and verified. Never imply readiness from boot alone.
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("status", "DOWN", "code", "FOUNDATION_INCOMPLETE"));
    }
}
