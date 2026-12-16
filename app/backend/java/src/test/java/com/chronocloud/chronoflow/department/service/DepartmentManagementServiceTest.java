package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DepartmentManagementServiceTest {
    @Test
    void rejectsUnauthorizedAccountCreationBeforeTakingOrganizationLock() {
        var mapper = mock(DepartmentManagementMapper.class);
        var service = new DepartmentManagementService(mapper, mock(com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper.class));
        var error = assertThrows(ResponseStatusException.class,
                () -> service.createAccount(1, 2, 3, "member", "password", true));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        assertEquals("没有操作该部门的权限", error.getReason());
        verify(mapper).manages(1, 2, 3, true);
        verify(mapper, never()).lockOrganization(anyLong());
        verify(mapper, never()).ensurePerson(anyLong(), anyString());
    }

    @Test
    void rechecksAuthorizationAfterLockBeforeCreatingAccount() {
        var mapper = mock(DepartmentManagementMapper.class);
        when(mapper.manages(1, 2, 3, false)).thenReturn(true, false);
        when(mapper.lockOrganization(2)).thenReturn(2L);
        var service = new DepartmentManagementService(mapper, mock(com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper.class));
        var error = assertThrows(ResponseStatusException.class,
                () -> service.createAccount(1, 2, 3, "member", "password", false));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verify(mapper, times(2)).manages(1, 2, 3, false);
        verify(mapper, never()).ensurePerson(anyLong(), anyString());
    }
    @Test
    void tenantAdministratorMustBeAuthorizedBeforeCreatingRoot() {
        var mapper = mock(DepartmentManagementMapper.class);
        var identities = mock(com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper.class);
        when(mapper.lockOrganization(2)).thenReturn(2L);
        var service = new DepartmentManagementService(mapper, identities);
        var error = assertThrows(ResponseStatusException.class,
                () -> service.createRootDepartment(1, 2, "教务处", "A1", "password"));
        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verify(identities).manages(1, 2);
        verify(mapper, never()).createDepartment(anyLong(), any(), anyString());
    }

    @Test
    void creatingEmptyTenantDoesNotCreateDepartments() {
        var mapper = mock(DepartmentManagementMapper.class);
        var identities = mock(com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper.class);
        var service = new DepartmentManagementService(mapper, identities);
        var actor = new com.chronocloud.chronoflow.auth.security.AdminPrincipal(1L, null, "super_admin", "platform");
        service.createEmptyTenant(actor, "学校");
        verify(mapper, never()).createDepartment(anyLong(), any(), anyString());
    }
}
