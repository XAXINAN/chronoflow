package com.chronocloud.chronoflow.web;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import jakarta.servlet.FilterChain;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import com.chronocloud.chronoflow.auth.security.UserAuthFilter;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Item 67: authentication failures carry a machine-readable code without changing `detail`. */
class AuthErrorContractTest {
    private final ObjectMapper json = new ObjectMapper();

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void unauthorizedCarriesUnauthenticatedCode() throws Exception {
        ResponseEntity<Map<String, Object>> response = new ApiErrorHandler().status(
                new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing bearer token"));
        assertEquals(401, response.getStatusCode().value());
        assertEquals("Missing bearer token", response.getBody().get("detail"));
        assertEquals("unauthenticated", response.getBody().get("code"));
    }

    @Test void disabledAccountCarriesAccountDisabledCode() {
        ResponseEntity<Map<String, Object>> response = new ApiErrorHandler().status(
                new ResponseStatusException(HttpStatus.FORBIDDEN, "Account disabled"));
        assertEquals(403, response.getStatusCode().value());
        assertEquals("Account disabled", response.getBody().get("detail"));
        assertEquals("account_disabled", response.getBody().get("code"));
    }

    @Test void adminDisabledAndTenantDisabledAreClassified() {
        assertEquals("account_disabled", new ApiErrorHandler().status(
                new ResponseStatusException(HttpStatus.FORBIDDEN, "管理员账号已停用")).getBody().get("code"));
        for (String detail : java.util.List.of("所属租户已停用，请联系平台管理员", "租户已停用", "租户管理员未绑定有效租户")) {
            ResponseEntity<Map<String, Object>> response = new ApiErrorHandler().status(
                    new ResponseStatusException(HttpStatus.FORBIDDEN, detail));
            assertEquals(detail, response.getBody().get("detail"));
            assertEquals("tenant_disabled", response.getBody().get("code"));
        }
    }

    @Test void ordinaryForbiddenKeepsDetailAndIsNotClassifiedAsSessionInvalid() {
        ResponseEntity<Map<String, Object>> response = new ApiErrorHandler().status(
                new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作该部门的权限"));
        assertEquals(403, response.getStatusCode().value());
        assertEquals("没有操作该部门的权限", response.getBody().get("detail"));
        assertEquals("forbidden", response.getBody().get("code"));
        assertNotEquals("account_disabled", response.getBody().get("code"));
    }

    @Test void filterWritesSameCodes() throws Exception {
        var decoder = mock(JwtDecoder.class);
        var mapper = mock(AuthenticationMapper.class);
        when(decoder.decode("valid")).thenReturn(Jwt.withTokenValue("valid").header("alg", "HS256")
                .subject("1").issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build());
        when(mapper.revokedCount(anyString())).thenReturn(0);
        when(mapper.userTokenVersion(1)).thenReturn(0L);
        when(mapper.userDisabled(1)).thenReturn(false);
        var filter = new UserAuthFilter(decoder, mapper);
        var ok = new MockHttpServletResponse();
        filter.doFilter(request(), ok, mock(FilterChain.class));
        assertEquals(200, ok.getStatus());

        when(mapper.userDisabled(1)).thenReturn(true);
        var disabled = new MockHttpServletResponse();
        filter.doFilter(request(), disabled, mock(FilterChain.class));
        assertEquals(403, disabled.getStatus());
        assertEquals("Account disabled", json.readTree(disabled.getContentAsString()).path("detail").asText());
        assertEquals("account_disabled", json.readTree(disabled.getContentAsString()).path("code").asText());

        when(mapper.userDisabled(1)).thenReturn(null);
        var unknown = new MockHttpServletResponse();
        filter.doFilter(request(), unknown, mock(FilterChain.class));
        assertEquals(401, unknown.getStatus());
        assertEquals("unauthenticated", json.readTree(unknown.getContentAsString()).path("code").asText());
    }

    private static MockHttpServletRequest request() {
        var request = new MockHttpServletRequest("GET", "/todos");
        request.addHeader("Authorization", "Bearer valid");
        return request;
    }
}
