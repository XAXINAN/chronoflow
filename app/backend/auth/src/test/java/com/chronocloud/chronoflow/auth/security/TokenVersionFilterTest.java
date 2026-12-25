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

/** Items 55/59: tokens carrying an older account version are rejected. */
class TokenVersionFilterTest {
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private final JwtDecoder decoder = mock(JwtDecoder.class);
    private final AuthenticationMapper mapper = mock(AuthenticationMapper.class);
    private final UserAuthFilter filter = new UserAuthFilter(decoder, mapper);

    TokenVersionFilterTest() {
        when(mapper.revokedCount(anyString())).thenReturn(0);
        when(mapper.userDisabled(1)).thenReturn(false);
    }

    @Test void tokenWithOlderVersionIsRejected() throws Exception {
        when(decoder.decode("valid")).thenReturn(token(1L));
        when(mapper.userTokenVersion(1)).thenReturn(2L);
        var response = new MockHttpServletResponse();
        filter.doFilter(request(), response, mock(FilterChain.class));
        assertEquals(401, response.getStatus());
        assertEquals("session_invalid", com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(response.getContentAsString()).path("code").asText());
    }

    @Test void currentVersionIsAccepted() throws Exception {
        when(decoder.decode("valid")).thenReturn(token(1L));
        when(mapper.userTokenVersion(1)).thenReturn(1L);
        var response = new MockHttpServletResponse();
        var chain = mock(FilterChain.class);
        filter.doFilter(request(), response, chain);
        assertEquals(200, response.getStatus());
        verify(chain).doFilter(any(), any());
    }

    @Test void legacyTokenWithoutVersionClaimIsAccepted() throws Exception {
        when(decoder.decode("valid")).thenReturn(Jwt.withTokenValue("valid").header("alg", "HS256")
                .subject("1").issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build());
        when(mapper.userTokenVersion(1)).thenReturn(0L);
        var response = new MockHttpServletResponse();
        filter.doFilter(request(), response, mock(FilterChain.class));
        assertEquals(200, response.getStatus());
    }

    @Test void nonIntegralNegativeBooleanOrStringVersionsAreRejected() throws Exception {
        for (Object bad : java.util.List.of(1.5, -1L, "1", true)) {
            when(decoder.decode("valid")).thenReturn(versionClaimToken(bad));
            var response = new MockHttpServletResponse();
            filter.doFilter(request(), response, mock(FilterChain.class));
            assertEquals(401, response.getStatus(), "ver=" + bad);
            assertEquals("unauthenticated", com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                    .readTree(response.getContentAsString()).path("code").asText());
        }
        verifyNoInteractions(mapper);
    }

    private static Jwt token(long version) {
        return Jwt.withTokenValue("valid").header("alg", "HS256").subject("1").claim("ver", version)
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    private static Jwt versionClaimToken(Object version) {
        return Jwt.withTokenValue("valid").header("alg", "HS256").subject("1").claim("ver", version)
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build();
    }

    private static MockHttpServletRequest request() {
        var request = new MockHttpServletRequest("GET", "/todos");
        request.addHeader("Authorization", "Bearer valid");
        return request;
    }
}
