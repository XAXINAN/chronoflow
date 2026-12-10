package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantAccessRepository;
import com.chronocloud.chronoflow.tenant.service.TenantAccessService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

class TenantAccessServiceTest {
    @Test void rejectsManagedScopeForAnotherTenant() {
        var repository=mock(TenantAccessRepository.class);
        when(repository.tenantState(1L)).thenReturn(List.of(new boolean[]{false,false}));
        var service=new TenantAccessService(repository);
        var admin=new AdminPrincipal(7L,1L,"tenant_admin","manager");
        var error=assertThrows(ResponseStatusException.class,()->service.managedOrganizations(2L,admin));
        assertEquals(HttpStatus.FORBIDDEN,error.getStatusCode());
    }
}
