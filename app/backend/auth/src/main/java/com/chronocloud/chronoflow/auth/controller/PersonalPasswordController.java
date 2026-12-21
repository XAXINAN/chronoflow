package com.chronocloud.chronoflow.auth.controller;
import com.chronocloud.chronoflow.auth.service.PersonalPasswordService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
public class PersonalPasswordController {
    private final PersonalPasswordService service;
    public PersonalPasswordController(PersonalPasswordService service){this.service=service;}
    @PostMapping("/me/password/request-code") public Map<String,String> request(@AuthenticationPrincipal Long user,HttpServletRequest request){return service.requestCode(user,request.getRemoteAddr());}
    @PutMapping("/me/password") public Map<String,Boolean> set(@AuthenticationPrincipal Long user,@Valid @RequestBody Password body){service.setPassword(user,body.code(),body.password());return Map.of("updated",true);}
    public record Password(@NotBlank @Size(max=16) String code,@NotBlank @Size(min=12,max=72) String password){}
}
