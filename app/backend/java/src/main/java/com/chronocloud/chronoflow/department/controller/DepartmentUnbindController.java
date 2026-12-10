package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.department.service.DepartmentUnbindService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class DepartmentUnbindController {
    private final DepartmentUnbindService service;
    public DepartmentUnbindController(DepartmentUnbindService service) { this.service=service; }
    @PostMapping("/me/department-accounts/{account}/unbind/request-code")
    public Map<String,String> requestCode(@AuthenticationPrincipal Long user, @PathVariable long account, HttpServletRequest request) {
        return service.requestCode(user,account,request.getRemoteAddr());
    }
    @PostMapping("/me/department-accounts/{account}/unbind")
    public Map<String,Boolean> unbind(@AuthenticationPrincipal Long user, @PathVariable long account, @Valid @RequestBody Code body) {
        service.unbind(user,account,body.code()); return Map.of("unbound",true);
    }
    public record Code(@NotBlank @Size(max=16) String code) {}
}
