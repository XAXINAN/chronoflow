package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentManagementService {
    private final DepartmentManagementMapper mapper;
    private final com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();
    public DepartmentManagementService(DepartmentManagementMapper mapper, com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators) { this.mapper = mapper; this.tenantAdministrators = tenantAdministrators; }

    @Transactional
    public Map<String,Object> createEmptyTenant(AdminPrincipal actor, String name) {
        if (actor == null || !"super_admin".equals(actor.role())) throw forbidden();
        String tenantName=clean(name);
        if(tenantName.length()<2 || tenantName.length()>80) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"租户名称长度须为 2 到 80 个字符");
        if(mapper.tenantNameCount(tenantName)>0) throw new ResponseStatusException(HttpStatus.CONFLICT,"租户名称已存在");
        String random = UUID.randomUUID().toString().replace("-", "").toUpperCase(Locale.ROOT);
        String code = random.substring(0, 12);
        long tenant;
        try { tenant = mapper.createOrganization(tenantName, "org-" + random.toLowerCase(Locale.ROOT), code); }
        catch (DataIntegrityViolationException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,"租户名称或 ID 冲突，请重试"); }
        mapper.auditTenantCreate(actor.id(),tenant);
        return Map.of("organization_id", code, "tenant_id", tenant);
    }

    @Transactional
    public Map<String,Object> createRootDepartment(long user, long tenant, String name, String number, String password) {
        String departmentName=clean(name), personnelNumber=clean(number);
        if (mapper.lockOrganization(tenant)==null) throw forbidden();
        if (!tenantAdministrators.manages(user,tenant)) throw forbidden();
        String hashed=hash(password);
        long department=mapper.createDepartment(tenant,null,departmentName);
        long person=mapper.ensurePerson(tenant,personnelNumber);
        Long account=mapper.createAccount(tenant,department,person,"primary",hashed);
        if (account==null) throw new ResponseStatusException(HttpStatus.CONFLICT,"该人员已有部门身份");
        mapper.audit(user,null,tenant,department,"department.create",account);
        return Map.of("department_id",mapper.publicDepartmentId(tenant,department),"department_key",department,"account_id",account);
    }

    public List<DepartmentManagementMapper.ManagedDepartment> managed(long user) { return mapper.managedDepartments(user); }

    @Transactional
    public Map<String,Object> createDepartment(long user, long tenant, long parent, String name, String number, String password) {
        String departmentName = clean(name), personnelNumber = clean(number);
        requireScope(user, tenant, parent, false);
        String hash = hash(password);
        requireLockedScope(user, tenant, parent, false);
        long department = mapper.createDepartment(tenant, parent, departmentName);
        long person = mapper.ensurePerson(tenant, personnelNumber);
        long account = mapper.createAccount(tenant, department, person, "primary", hash);
        mapper.audit(user, null, tenant, department, "department.create", account);
        return Map.of("department_id", mapper.publicDepartmentId(tenant,department), "department_key", department, "account_id", account);
    }

    @Transactional
    public Map<String,Object> createAccount(long user, long tenant, long department, String number, String password, boolean administrator) {
        String personnelNumber = clean(number);
        // 创建管理员账号属于高危操作（需求 6）：仅本部门或上级主管理员可执行，
        // 防止后增加的管理员绕过“增加管理员须高危权限”的限制自行创建管理员账号。
        requireScope(user, tenant, department, administrator);
        String hash = hash(password);
        requireLockedScope(user, tenant, department, administrator);
        long person = mapper.ensurePerson(tenant, personnelNumber);
        try {
            Long account = mapper.createAccount(tenant, department, person, administrator ? "admin" : "member", hash);
            if (account == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "该部门已存在此工号的账号");
            mapper.audit(user, null, tenant, department, administrator ? "administrator.create" : "member.create", account);
            return Map.of("account_id", account);
        } catch (DataIntegrityViolationException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "该部门已存在此工号的账号");
        }
    }

    public List<DepartmentManagementMapper.Account> accounts(long user, long tenant, long department) {
        requireScope(user, tenant, department, false);
        return mapper.accounts(tenant, department);
    }
    public void requireScope(long user, long tenant, long department, boolean highRisk) {
        if (!mapper.manages(user, tenant, department, highRisk)) throw forbidden();
    }
    private void requireLockedScope(long user, long tenant, long department, boolean highRisk) {
        if (mapper.lockOrganization(tenant) == null) throw forbidden();
        requireScope(user, tenant, department, highRisk);
    }
    private String hash(String password) {
        if (password == null || password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "初始密码不能为空且不能超过 72 字节");
        return passwords.encode(password);
    }
    private String clean(String value) {
        if (value == null || value.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "必填字段不能为空");
        return value.strip();
    }
    private ResponseStatusException forbidden() { return new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作该部门的权限"); }
}