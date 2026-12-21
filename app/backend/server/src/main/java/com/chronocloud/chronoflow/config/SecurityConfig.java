package com.chronocloud.chronoflow.config;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.time.Duration;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import com.chronocloud.chronoflow.auth.security.RoutePolicy;
import com.chronocloud.chronoflow.auth.security.UserAuthFilter;
import com.chronocloud.chronoflow.auth.security.AdminAuthFilter;
import com.nimbusds.jose.jwk.source.ImmutableSecret;

@Configuration
public class SecurityConfig {
    @Bean
    SecretKey jwtSecretKey(@Value("${chronoflow.jwt-secret}") String secret,
                           Environment environment,
                           @Value("${APP_ENV:development}") String appEnv) {
        if (!java.util.Set.of("development", "test", "production").contains(appEnv.toLowerCase(Locale.ROOT))) {
            throw new IllegalStateException("APP_ENV must be development, test, or production");
        }
        boolean productionProfile = Arrays.stream(environment.getActiveProfiles())
                .anyMatch("production"::equalsIgnoreCase);
        if (productionProfile && !"production".equalsIgnoreCase(appEnv)) {
            throw new IllegalStateException("APP_ENV must be production when the production profile is active");
        }
        boolean production = "production".equalsIgnoreCase(appEnv) || productionProfile;
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32
                || (production && (secret.toLowerCase(Locale.ROOT).contains("change-me") || secret.toLowerCase(Locale.ROOT).contains("replace-with")))) {
            throw new IllegalStateException("JWT_SECRET must be a unique secret of at least 32 bytes in production");
        }
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey key) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        // PyJWT validates exp without a clock-skew allowance; keep both services aligned.
        decoder.setJwtValidator(new JwtTimestampValidator(Duration.ZERO));
        return decoder;
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http, UserAuthFilter userAuthFilter, AdminAuthFilter adminAuthFilter) throws Exception {
        return http.csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(RoutePolicy.publicMatchers()).permitAll()
                        .anyRequest().authenticated())
                .addFilterBefore(adminAuthFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(userAuthFilter, UsernamePasswordAuthenticationFilter.class)
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .build();
    }
}
