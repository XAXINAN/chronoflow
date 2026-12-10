package com.chronocloud.chronoflow.auth.security;

import com.chronocloud.chronoflow.auth.service.AdminTokenVersions;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

/**
 * Stamps administrator JWTs with their account token version at issue time.
 *
 * <p>Admin login lives in the admin module; wrapping the shared encoder here
 * keeps issuance versioned for every admin token without duplicating login
 * logic, and leaves user/join-lookup tokens untouched. Existing clients that
 * mint admin tokens with an explicit {@code ver} claim are passed through
 * unchanged.</p>
 */
@Configuration
public class AdminTokenVersionEncoder {
    @Bean
    @Primary
    JwtEncoder adminVersionedJwtEncoder(@Qualifier("jwtEncoder") JwtEncoder delegate, AdminTokenVersions versions) {
        return parameters -> {
            JwtClaimsSet claims = parameters.getClaims();
            if ("admin".equals(claims.getClaim("type")) && claims.getClaim("ver") == null
                    && claims.getSubject() != null && claims.getSubject().matches("\\d+")) {
                long version = versions.currentVersion(Long.parseLong(claims.getSubject()));
                JwtClaimsSet versioned = JwtClaimsSet.from(claims).claim("ver", version).build();
                return delegate.encode(JwtEncoderParameters.from(parameters.getJwsHeader(), versioned));
            }
            return delegate.encode(parameters);
        };
    }
}
