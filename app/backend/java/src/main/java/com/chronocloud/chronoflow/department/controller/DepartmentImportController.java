package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.service.DepartmentImportService;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
@RestController
public class DepartmentImportController {
    private final DepartmentImportService service;
    public DepartmentImportController(DepartmentImportService service){this.service=service;}
    @PostMapping(value="/department-admin/organizations/{tenant}/departments/{department}/accounts/import",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public DepartmentImportService.Result importMembers(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@RequestPart("file") MultipartFile file){return service.importMembers(user,tenant,department,file);}
}
