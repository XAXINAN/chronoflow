package com.chronocloud.chronoflow.org.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import com.chronocloud.chronoflow.org.model.GroupRequests.PushDeviceRequest;
import com.chronocloud.chronoflow.org.service.GroupPushDeviceService;
import jakarta.validation.Valid;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/groups/push-devices")
public class GroupPushController {
    private final GroupPushDeviceService service;

    public GroupPushController(GroupPushDeviceService service) {
        this.service = service;
    }

    @PostMapping("/register")
    public OkResponse register(@Valid @RequestBody PushDeviceRequest body) {
        service.register(userId(), body);
        return new OkResponse(true);
    }

    @PostMapping("/unregister")
    public OkResponse unregister(@Valid @RequestBody PushDeviceRequest body) {
        service.unregister(userId(), body);
        return new OkResponse(true);
    }

    private static long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long id)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return id;
    }
}
