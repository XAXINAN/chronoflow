package com.chronocloud.chronoflow.auth.security;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuthenticationFailureTest {
    @AfterEach void clearSecurityContext() { SecurityContextHolder.clearContext(); }

    @Test void userDatabaseFailureIsNotReportedAsInvalidToken() throws Exception {
        var decoder = mock(JwtDecoder.class);
        var mapper = mock(AuthenticationMapper.class);
        when(decoder.decode("valid")).thenReturn(token("user"));
        when(mapper.userDisabled(1)).thenThrow(new DataAccessResourceFailureException("sensitive database error"));
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);
        new UserAuthFilter(decoder, mapper).doFilter(request("/todos"), response, chain);
        assertEquals(503, response.getStatus());
        assertFalse(response.getContentAsString().contains("sensitive database error"));
        verifyNoInteractions(chain);
    }

    @Test void adminDatabaseFailureIsNotReportedAsInvalidToken() throws Exception {
        var decoder = mock(JwtDecoder.class);
        var mapper = mock(AuthenticationMapper.class);
        when(decoder.decode("valid")).thenReturn(token("admin"));
        when(mapper.admin(1)).thenThrow(new DataAccessResourceFailureException("sensitive database error"));
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);
        new AdminAuthFilter(decoder, mapper).doFilter(request("/admin/me"), response, chain);
        assertEquals(503, response.getStatus());
        assertFalse(response.getContentAsString().contains("sensitive database error"));
        verifyNoInteractions(chain);
    }

    @Test void invalidTokensStillReturnUnauthorized() throws Exception {
        var decoder = mock(JwtDecoder.class);
        when(decoder.decode("valid")).thenThrow(new JwtException("invalid"));
        var mapper = mock(AuthenticationMapper.class);
        var response = new MockHttpServletResponse();
        new UserAuthFilter(decoder, mapper).doFilter(request("/todos"), response, mock(FilterChain.class));
        assertEquals(401, response.getStatus());
        verifyNoInteractions(mapper);
    }

    @Test void userFilterAcceptsLegacyAndUserTokensButRejectsAdminTokens() throws Exception {
        var decoder = mock(JwtDecoder.class);
        var mapper = mock(AuthenticationMapper.class);
        when(mapper.userDisabled(1)).thenReturn(false);
        var filter = new UserAuthFilter(decoder, mapper);
        Jwt legacy = Jwt.withTokenValue("valid").header("alg", "HS256").subject("1")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
        for (Jwt valid : java.util.List.of(legacy, token("user"))) {
            when(decoder.decode("valid")).thenReturn(valid);
            var response = new MockHttpServletResponse();
            var chain = mock(FilterChain.class);
            filter.doFilter(request("/todos"), response, chain);
            verify(chain).doFilter(any(), any());
            assertEquals(200, response.getStatus());
            SecurityContextHolder.clearContext();
        }
        when(decoder.decode("valid")).thenReturn(token("admin"));
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);
        filter.doFilter(request("/todos"), response, chain);
        assertEquals(401, response.getStatus());
        verifyNoInteractions(chain);
    }

    private static MockHttpServletRequest request(String path) {
        var request = new MockHttpServletRequest("GET", path);
        request.addHeader("Authorization", "Bearer valid");
        return request;
    }

    private static Jwt token(String type) {
        return Jwt.withTokenValue("valid").header("alg", "HS256").subject("1").claim("type", type)
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
    }
}
