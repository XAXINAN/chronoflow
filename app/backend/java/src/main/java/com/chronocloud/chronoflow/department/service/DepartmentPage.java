package com.chronocloud.chronoflow.department.service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
public record DepartmentPage(Long before,int limit) {
    public DepartmentPage {
        if ((before!=null && before<=0) || limit<1 || limit>100) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"分页参数无效");
    }
    public static DepartmentPage first(){return new DepartmentPage(null,100);}
}
