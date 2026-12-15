package com.chronocloud.chronoflow.department.controller;

import com.chronocloud.chronoflow.department.service.DepartmentLoginService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
public class DepartmentLoginController {
    private final DepartmentLoginService service;
    public DepartmentLoginController(DepartmentLoginService service) { this.service=service; }
    @PostMapping("/auth/department-admin/request-code")
    public Map<String,String> requestCode(@Valid @RequestBody Phone body,HttpServletRequest request) { return service.requestCode(body.phone(),request.getRemoteAddr()); }
    @PostMapping("/auth/department-admin/verify")
    public Map<String,Object> login(@Valid @RequestBody Login body) { return service.login(body.phone(),body.code()); }
    public record Phone(@NotBlank @Size(min=6,max=32) String phone) {}
    public record Login(@NotBlank @Size(min=6,max=32) String phone,@NotBlank @Size(min=4,max=10) String code) {}
}
