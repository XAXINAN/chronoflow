package com.chronocloud.chronoflow.department.controller;
import com.chronocloud.chronoflow.department.service.DepartmentTreeService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/department-admin/organizations/{tenant}/departments/{department}")
public class DepartmentTreeController {
    private final DepartmentTreeService service;
    public DepartmentTreeController(DepartmentTreeService service){this.service=service;}
    @PostMapping("/move") public Map<String,Boolean> move(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@Valid @RequestBody Move body){service.move(user,tenant,department,body.parent_id()==0 ? null : body.parent_id(),body.confirmed());return Map.of("moved",true);}
    @PostMapping("/delete") public Map<String,Boolean> delete(@AuthenticationPrincipal Long user,@PathVariable long tenant,@PathVariable long department,@Valid @RequestBody Confirm body){service.delete(user,tenant,department,body.confirmed());return Map.of("deleted",true);}
    public record Move(@NotNull @PositiveOrZero Long parent_id,@NotNull Boolean confirmed) {}
    public record Confirm(@NotNull Boolean confirmed) {}
}
