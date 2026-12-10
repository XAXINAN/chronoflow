package com.chronocloud.chronoflow.auth.security;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import jakarta.servlet.FilterChain;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

/** Item 55: administrator tokens are invalidated by an account-level version. */
class AdminTokenVersionFilterTest {
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private final JwtDecoder decoder = mock(JwtDecoder.class);
    private final AuthenticationMapper mapper = mock(AuthenticationMapper.class);
    private final AdminAuthFilter filter = new AdminAuthFilter(decoder, mapper);

    AdminTokenVersionFilterTest() {
        when(mapper.admin(1)).thenReturn(new AdminPrincipal(1L, null, "super_admin", "admin"));
        when(mapper.adminDisabled(1)).thenReturn(false);
        when(mapper.revokedCount(anyString())).thenReturn(0);
    }

    @Test void staleAdminTokenIsUnauthenticated() throws Exception {
        when(decoder.decode("valid")).thenReturn(token(1L));
        when(mapper.adminTokenVersion(1)).thenReturn(2L);
        var response = new MockHttpServletResponse();
        filter.doFilter(request(), response, mock(FilterChain.class));
        assertEquals(401, response.getStatus());
        assertEquals("unauthenticated", com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(response.getContentAsString()).path("code").asText());
    }

    @Test void currentAdminVersionIsAccepted() throws Exception {
        when(decoder.decode("valid")).thenReturn(token(1L));
        when(mapper.adminTokenVersion(1)).thenReturn(1L);
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);
        filter.doFilter(request(), response, chain);
        assertEquals(200, response.getStatus());
        verify(chain).doFilter(any(), any());
    }

    @Test void legacyAdminTokenWithoutVersionClaimIsTreatedAsZero() throws Exception {
        when(decoder.decode("valid")).thenReturn(legacyToken());
        when(mapper.adminTokenVersion(1)).thenReturn(0L);
        var response = new MockHttpServletResponse();
        filter.doFilter(request(), response, mock(FilterChain.class));
        assertEquals(200, response.getStatus());
        SecurityContextHolder.clearContext();

        when(mapper.adminTokenVersion(1)).thenReturn(1L);
        var stale = new MockHttpServletResponse();
        filter.doFilter(request(), stale, mock(FilterChain.class));
        assertEquals(401, stale.getStatus());
    }

    private static Jwt token(long version) {
        return Jwt.withTokenValue("valid").header("alg", "HS256").subject("1").claim("type", "admin")
                .claim("ver", version).issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    private static Jwt legacyToken() {
        return Jwt.withTokenValue("valid").header("alg", "HS256").subject("1").claim("type", "admin")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    private static MockHttpServletRequest request() {
        var request = new MockHttpServletRequest("GET", "/admin/me");
        request.addHeader("Authorization", "Bearer valid");
        return request;
    }
}
