package com.chronocloud.chronoflow.auth.security;

import java.io.IOException;
import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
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
        return path.equals("/health") || path.equals("/ready") || path.startsWith("/actuator/")
                || path.startsWith("/attachments/preview/")
                || path.equals("/auth/request-code") || path.equals("/auth/verify") || path.equals("/auth/password")
                || path.equals("/auth/department-admin/password") || path.equals("/auth/department-admin/request-code") || path.equals("/auth/department-admin/verify")
                || path.startsWith("/admin/") || path.startsWith("/platform/") || path.startsWith("/tenant/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            if (request.getRequestURI().equals("/app/version")) chain.doFilter(request, response);
            else writeError(response, 401, "Missing bearer token");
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
            // Legacy tokens without a version claim are treated as version 0.
            tokenVersion = jwt.getClaim("ver") instanceof Number version ? version.longValue() : 0L;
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
                writeError(response, 403, "Account disabled");
                return;
            }
            // Account-level invalidation: tokens older than the current account
            // version are rejected even after an account is re-enabled.
            if (tokenVersion < mapper.userTokenVersion(userId)) {
                invalidToken(response);
                return;
            }
        } catch (DataAccessException exception) {
            SecurityContextHolder.clearContext();
            writeError(response, 503, "Authentication temporarily unavailable");
            return;
        }
        var authentication = new UsernamePasswordAuthenticationToken(userId, token, java.util.List.of());
        SecurityContextHolder.getContext().setAuthentication(authentication);
        request.setAttribute("chronoflow.raw-token", token);
        request.setAttribute("chronoflow.jwt", jwt);
        chain.doFilter(request, response);
    }

    static void invalidToken(HttpServletResponse response) throws IOException {
        SecurityContextHolder.clearContext();
        writeError(response, 401, "Invalid token");
    }

    static void writeError(HttpServletResponse response, int status, String detail) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        String code = com.chronocloud.chronoflow.web.ApiErrorHandler.authCode(status, detail);
        response.getWriter().write(code == null
                ? "{\"detail\":\"" + detail + "\"}"
                : "{\"detail\":\"" + detail + "\",\"code\":\"" + code + "\"}");
    }
}
