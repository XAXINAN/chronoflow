package com.chronocloud.chronoflow.web.controller;

import com.chronocloud.chronoflow.web.service.SystemService;
import com.chronocloud.chronoflow.web.model.SystemResponses.HealthResponse;
import com.chronocloud.chronoflow.web.model.SystemResponses.ReadinessResponse;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SystemController {
    private final SystemService service;
    public SystemController(SystemService service) { this.service=service; }
    @GetMapping("/health")
    public HealthResponse health() { return new HealthResponse("ok"); }
    @GetMapping("/ready")
    public ReadinessResponse ready() { return service.ready(); }
    @GetMapping("/app/version")
    public ResponseEntity<Object> appVersion(@RequestParam(defaultValue="android") String platform) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.appVersion(platform));
    }
}
