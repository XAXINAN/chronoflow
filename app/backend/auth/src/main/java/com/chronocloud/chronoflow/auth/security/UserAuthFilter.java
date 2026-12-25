package com.chronocloud.chronoflow.auth.security;

import java.io.IOException;
import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import com.chronocloud.chronoflow.common.http.ErrorResponseWriter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class UserAuthFilter extends OncePerRequestFilter {
    private final JwtDecoder decoder;
    private final AuthenticationMapper mapper;

    public UserAuthFilter(JwtDecoder decoder, AuthenticationMapper mapper) {
        this.decoder = decoder;
        this.mapper = mapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return RoutePolicy.isPublic(path) || RoutePolicy.isAdminPath(path);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            writeError(response, 401, "Missing bearer token", "unauthenticated");
            return;
        }
        String token = header.substring(7);
        Jwt jwt;
        long userId;
        long tokenVersion;
        try {
            jwt = decoder.decode(token);
            if (jwt.getSubject() == null || jwt.getExpiresAt() == null) throw new IllegalArgumentException("subject and expiry are required");
            String type = jwt.getClaimAsString("type");
            if (type != null && !"user".equals(type)) throw new IllegalArgumentException("wrong token type");
            userId = Long.parseLong(jwt.getSubject());
            tokenVersion = tokenVersion(jwt);
        } catch (JwtException | IllegalArgumentException exception) {
            invalidToken(response);
            return;
        }
        try {
            Boolean disabled = mapper.userDisabled(userId);
            if (disabled == null || mapper.revokedCount(TokenHash.sha256(token)) > 0) {
                invalidToken(response);
                return;
            }
            if (disabled) {
                // Report the disabled state first so clients can distinguish a
                // suspended account from a revoked session.
                writeError(response, 403, "Account disabled", "account_disabled");
                return;
            }
            // Account-level invalidation: tokens older than the current account
            // version are rejected even after an account is re-enabled.
            if (tokenVersion < mapper.userTokenVersion(userId)) {
                SecurityContextHolder.clearContext();
                writeError(response, 401, "Session invalid", "session_invalid");
                return;
            }
        } catch (DataAccessException exception) {
            SecurityContextHolder.clearContext();
            writeError(response, 503, "Authentication temporarily unavailable", null);
            return;
        }
        var authentication = new UsernamePasswordAuthenticationToken(userId, token, java.util.List.of());
        SecurityContextHolder.getContext().setAuthentication(authentication);
        request.setAttribute("chronoflow.raw-token", token);
        request.setAttribute("chronoflow.jwt", jwt);
        chain.doFilter(request, response);
    }

    /**
     * Strict token-version parsing: a missing claim is version 0 (legacy), but
     * boolean, non-integer (float/double/decimal) and negative versions are
     * rejected so malformed tokens fail the same way on Java and Python.
     */
    static long tokenVersion(Jwt jwt) {
        Object value = jwt.getClaim("ver");
        if (value == null) return 0L;
        if (!(value instanceof Number number) || number instanceof Double || number instanceof Float
                || number instanceof java.math.BigDecimal) {
            throw new IllegalArgumentException("invalid token version");
        }
        long version = number.longValue();
        if (version < 0) throw new IllegalArgumentException("invalid token version");
        return version;
    }

    static void invalidToken(HttpServletResponse response) throws IOException {
        SecurityContextHolder.clearContext();
        writeError(response, 401, "Invalid token", "unauthenticated");
    }

    static void writeError(HttpServletResponse response, int status, String detail, String code) throws IOException {
        ErrorResponseWriter.write(response, status, detail, code);
    }
}
