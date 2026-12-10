package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.service.DepartmentAccountActionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/department-admin/organizations/{tenant}/departments/{department}/accounts/{account}")
public class DepartmentAccountActionController {
    private final DepartmentAccountActionService service;
    public DepartmentAccountActionController(DepartmentAccountActionService service){this.service=service;}
    @PostMapping("/{action}/request-code")
    public Map<String,String> request(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long account,@PathVariable String action,HttpServletRequest request){return service.request(user,tenant,department,account,action,request.getRemoteAddr());}
    @PostMapping("/{action}")
    public Map<String,Boolean> execute(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@PathVariable long account,@PathVariable String action,@Valid @RequestBody Body body){service.execute(user,tenant,department,account,action,body.code(),body.initial_password());return Map.of("updated",true);}
    public record Body(@NotBlank @Size(max=16) String code,@Size(max=72) String initial_password){}
}
