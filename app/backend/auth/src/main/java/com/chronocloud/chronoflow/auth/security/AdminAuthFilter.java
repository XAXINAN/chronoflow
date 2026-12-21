package com.chronocloud.chronoflow.auth.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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

@Component
public class AdminAuthFilter extends OncePerRequestFilter {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AdminAuthFilter.class);
    private final JwtDecoder decoder;
    private final AuthenticationMapper mapper;

    public AdminAuthFilter(JwtDecoder decoder, AuthenticationMapper mapper) {
        this.decoder = decoder;
        this.mapper = mapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return RoutePolicy.isAdminLogin(path) || !RoutePolicy.isAdminPath(path);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            UserAuthFilter.writeError(response, 401, "Missing bearer token", "unauthenticated");
            return;
        }
        String raw = header.substring(7);
        Jwt jwt;
        long id;
        long tokenVersion;
        try {
            jwt = decoder.decode(raw);
            if (!"admin".equals(jwt.getClaimAsString("type")) || jwt.getSubject() == null || jwt.getExpiresAt() == null)
                throw new IllegalArgumentException("wrong token type");
            id = Long.parseLong(jwt.getSubject());
            // Legacy administrator tokens without a version claim are version 0.
            tokenVersion = jwt.getClaim("ver") instanceof Number version ? version.longValue() : 0L;
        } catch (JwtException | IllegalArgumentException exception) {
            log.warn("Admin token validation failed: {}", exception.getClass().getSimpleName());
            UserAuthFilter.invalidToken(response);
            return;
        }
        AdminPrincipal account;
        try {
            account = mapper.admin(id);
            if (account == null || mapper.revokedCount(TokenHash.sha256(raw)) > 0) {
                UserAuthFilter.invalidToken(response);
                return;
            }
            if (!"super_admin".equals(account.role())) {
                UserAuthFilter.writeError(response, 403, "当前账号没有管理权限", "forbidden");
                return;
            }
            Boolean disabled = mapper.adminDisabled(id);
            if (disabled == null) {
                UserAuthFilter.invalidToken(response);
                return;
            }
            if (disabled) {
                UserAuthFilter.writeError(response, 403, "管理员账号已停用", "account_disabled");
                return;
            }
            if (tokenVersion < mapper.adminTokenVersion(id)) {
                // Account-level invalidation: reject sessions issued before the
                // last disable/credential change even after re-enabling.
                UserAuthFilter.invalidToken(response);
                return;
            }
        } catch (DataAccessException exception) {
            SecurityContextHolder.clearContext();
            UserAuthFilter.writeError(response, 503, "Authentication temporarily unavailable", null);
            return;
        }
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(account, raw, java.util.List.of()));
        request.setAttribute("chronoflow.raw-token", raw);
        request.setAttribute("chronoflow.jwt", jwt);
        chain.doFilter(request, response);
    }
}
