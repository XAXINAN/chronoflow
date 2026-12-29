package com.chronocloud.chronoflow;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Testcontainers;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * DB-backed security contracts for the auth module fixes:
 * H-01 (password failure counting/lockout survives failed-login rollback) and
 * H-02 (server-side legal-policy version validation + consent monotonicity).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"APP_ENV=test", "DEV_OTP=123456", "SMS_PROVIDER=", "ALIYUN_SMS_ACCESS_KEY_ID=",
                "ALIYUN_SMS_ACCESS_KEY_SECRET=", "ALIYUN_SMS_SIGN_NAME=", "ALIYUN_SMS_TEMPLATE_CODE=",
                "MAIL_PROVIDER=", "ALIYUN_DM_ACCESS_KEY_ID=", "ALIYUN_DM_ACCESS_KEY_SECRET=",
                "ALIYUN_DM_ACCOUNT_NAME=", "ALIYUN_DM_FROM_ALIAS=", "EMAIL_SMTP_HOST=",
                "EMAIL_SMTP_USERNAME=", "EMAIL_SMTP_PASSWORD=", "EMAIL_FROM=",
                "OSS_ACCESS_KEY_ID=", "OSS_ACCESS_KEY_SECRET=", "ALIYUN_CLOUDAUTH_ACCESS_KEY_ID=",
                "ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET=", "REALNAME_DATA_KEY=UNLUb1ju-iH0DdMHEdz6tslo_qngA9X2GZzP0OG49Ko=",
                "chronoflow.legal-policy-version=1.0",
                "chronoflow.retention.enabled=true", "chronoflow.retention.batch-size=2",
                "SENSITIVE_DATA_ACTIVE_KEY=test", "SENSITIVE_DATA_KEYS=test=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                "SENSITIVE_CONTACT_INDEX_KEY=AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA="})
@Testcontainers
class AuthSecurityIntegrationTest {
    private static final String JWT_SECRET = "test-only-jwt-secret-for-postgresql-contracts";

    static PostgreSQLContainer<?> postgres;

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        String external = System.getenv("CHRONOFLOW_INTEGRATION_JDBC_URL");
        if (external == null || external.isBlank()) {
            postgres = new PostgreSQLContainer<>("postgres:17-alpine")
                    .withDatabaseName("chronoflow_test").withUsername("chronoflow_test")
                    .withPassword("chronoflow_test").withInitScript("schema.sql");
            postgres.start();
            registry.add("spring.datasource.url", postgres::getJdbcUrl);
            registry.add("spring.datasource.username", postgres::getUsername);
            registry.add("spring.datasource.password", postgres::getPassword);
        } else {
            if (!external.startsWith("jdbc:postgresql://")) throw new IllegalArgumentException("Invalid integration database URL");
            var url = java.net.URI.create(external.substring(5));
            if (!java.util.Set.of("localhost", "127.0.0.1", "::1").contains(url.getHost())
                    || url.getPath() == null || !url.getPath().endsWith("_test")
                    || url.getRawQuery() != null || url.getRawFragment() != null || url.getUserInfo() != null) {
                throw new IllegalArgumentException("Integration database must be a loopback database ending in _test without URL options");
            }
            String user = java.util.Objects.requireNonNull(System.getenv("CHRONOFLOW_INTEGRATION_DB_USER"));
            String password = java.util.Objects.requireNonNull(System.getenv("CHRONOFLOW_INTEGRATION_DB_PASSWORD"));
            registry.add("spring.datasource.url", () -> external);
            registry.add("spring.datasource.username", () -> user);
            registry.add("spring.datasource.password", () -> password);
        }
        registry.add("chronoflow.jwt-secret", () -> JWT_SECRET);
    }

    @AfterAll
    static void stopDatabase() { if (postgres != null) postgres.stop(); }

    @LocalServerPort int port;
    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper objectMapper;
    @Autowired JwtEncoder jwtEncoder;
    @Autowired com.chronocloud.chronoflow.common.security.ContactData contacts;
    @Autowired com.chronocloud.chronoflow.auth.service.UserTokenVersions userTokenVersions;
    @Value("${chronoflow.jwt-secret}") String configuredSecret;

    @BeforeEach
    void clearRows() {
        jdbc.update("DELETE FROM sms_outbox");
        jdbc.update("DELETE FROM personal_password_attempts");
        jdbc.update("DELETE FROM user_login_passwords");
        jdbc.update("DELETE FROM audit_logs");
        jdbc.update("DELETE FROM admin_audits");
        jdbc.update("DELETE FROM admin_accounts");
        jdbc.update("DELETE FROM email_bindings");
        jdbc.update("DELETE FROM real_name_verifications");
        jdbc.update("DELETE FROM attachment_object_cleanups");
        jdbc.update("DELETE FROM attachment_upload_intents");
        jdbc.update("DELETE FROM attachments");
        jdbc.update("DELETE FROM todos");
        jdbc.update("DELETE FROM events");
        jdbc.update("DELETE FROM revoked_user_tokens");
        jdbc.update("DELETE FROM user_token_versions");
        jdbc.update("DELETE FROM admin_token_versions");
        jdbc.update("DELETE FROM verification_challenges");
        jdbc.update("DELETE FROM verification_sends");
        jdbc.update("DELETE FROM users");
        jdbc.update("DELETE FROM chronoflow_number_claims");
    }

    @Test
    void wrongPasswordsPersistAttemptsAndLockAcrossFailedLogins() throws Exception {
        String phone = "13800139931";
        String password = "correct-password-123";
        long userId = createUser(phone);
        jdbc.update("INSERT INTO user_login_passwords(user_id,password_hash) VALUES (?,?)", userId,
                new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password));

        for (int i = 0; i < 5; i++) {
            int status = postOnce("/auth/password", Map.of("phone", phone, "password", "wrong-password",
                    "age_confirmed", true, "legal_policy_version", "1.0")).getStatusCode().value();
            assertTrue(status == 401 || status == 429, "attempt " + i + " -> " + status);
        }

        // The attempt rows and the lock must survive the failed-login exception
        // (they used to roll back with the enclosing transaction).
        assertEquals(5, jdbc.queryForObject(
                "SELECT COUNT(*) FROM personal_password_attempts WHERE subject_hash=?",
                Integer.class, hmac("personal-password:" + phone)));
        assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(DISTINCT ip_hash) FROM personal_password_attempts", Integer.class));
        assertNotNull(jdbc.queryForObject(
                "SELECT locked_until FROM user_login_passwords WHERE user_id=?",
                OffsetDateTime.class, userId));

        // The 6th attempt, now with the correct password, is still rejected while locked.
        assertEquals(429, postOnce("/auth/password", Map.of("phone", phone, "password", password,
                "age_confirmed", true, "legal_policy_version", "1.0")).getStatusCode().value());
    }

    @Test
    void loginAndVerifyRejectNonCurrentLegalPolicyVersion() throws Exception {
        String phone = "13800139932";
        issueCode(phone, "123456", Instant.now().plusSeconds(300));

        assertEquals(422, post("/auth/verify", Map.of("phone", phone, "code", "123456",
                "age_confirmed", true, "legal_policy_version", "2.0")).getStatusCode().value());
        assertEquals(422, post("/auth/verify", Map.of("phone", phone, "code", "123456",
                "age_confirmed", true, "legal_policy_version", "0.9")).getStatusCode().value());

        // The code is still unconsumed and the current version is accepted.
        assertEquals(200, post("/auth/verify", Map.of("phone", phone, "code", "123456",
                "age_confirmed", true, "legal_policy_version", "1.0")).getStatusCode().value());
    }

    @Test
    void loginAcceptsLegacyPolicyVersionForUpgrade() throws Exception {
        String phone = "13800139937";
        issueCode(phone, "123456", Instant.now().plusSeconds(300));

        assertEquals(200, post("/auth/verify", Map.of("phone", phone, "code", "123456",
                "age_confirmed", true, "legal_policy_version", "1.1")).getStatusCode().value());

        issueCode(phone, "123456", Instant.now().plusSeconds(300));
        assertEquals(200, post("/auth/verify", Map.of("phone", phone, "code", "123456",
                "age_confirmed", true, "legal_policy_version", "1.0")).getStatusCode().value());
    }

    @Test
    void consentRejectsOlderEqualAndFutureAcceptedTimes() throws Exception {
        long userId = createUser("13800139933");
        String accessToken = versionedToken(userId, userTokenVersions.currentVersion(userId));
        OffsetDateTime accepted = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);

        assertEquals(true, json(postAs("/auth/consent", Map.of("legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken)).path("updated").asBoolean());

        // Equal accepted_at must not count as an update (strict <).
        assertEquals(false, json(postAs("/auth/consent", Map.of("legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken)).path("updated").asBoolean());

        // Older accepted_at must not downgrade.
        assertEquals(false, json(postAs("/auth/consent", Map.of("legal_policy_version", "1.0", "age_confirmed", true,
                "accepted_at", accepted.minusDays(30).toString()), accessToken)).path("updated").asBoolean());

        // Obviously-future accepted_at is rejected outright.
        assertEquals(422, postAs("/auth/consent", Map.of("legal_policy_version", "3.0", "age_confirmed", true,
                "accepted_at", accepted.plusHours(1).toString()), accessToken).getStatusCode().value());
    }

    private String versionedToken(long userId, long version) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().id("ver-" + userId + "-" + System.nanoTime())
                .subject(Long.toString(userId)).claim("type", "user").claim("ver", version)
                .issuedAt(now).expiresAt(now.plusSeconds(3600));
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build())).getTokenValue();
    }

    private long createUser(String phone) {
        long id = jdbc.queryForObject("SELECT nextval('users_id_seq')", Long.class);
        jdbc.update("INSERT INTO users(id, phone, phone_index, chronoflow_number, disabled, created_at) VALUES (?, ?, ?, ?, false, now())",
                id, contacts.encryptPhone(id, phone), contacts.phoneIndex(phone), "test_" + id);
        jdbc.update("INSERT INTO chronoflow_number_claims(number_key) VALUES (?)", "test_" + id);
        for (String fragment : contacts.phoneFragments(phone)) {
            jdbc.update("INSERT INTO user_phone_fragments(user_id,fragment_index) VALUES (?,?)", id, fragment);
        }
        return id;
    }

    private void issueCode(String phone, String code, Instant expiresAt) throws Exception {
        String subjectKey = hmac("sms:" + phone);
        String codeHash = hmac(subjectKey + ":" + code);
        jdbc.update("INSERT INTO verification_challenges(subject_key, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)",
                subjectKey, codeHash, expiresAt.atOffset(ZoneOffset.UTC));
    }

    private String hmac(String value) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(configuredSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
    }

    private ResponseEntity<String> post(String path, Object body) {
        return send(HttpMethod.POST, path, body, null);
    }

    private ResponseEntity<String> postOnce(String path, Object body) throws Exception {
        var request = java.net.http.HttpRequest.newBuilder(URI.create(uri(path)))
                .header("Content-Type", "application/json")
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();
        var response = java.net.http.HttpClient.newHttpClient().send(request,
                java.net.http.HttpResponse.BodyHandlers.ofString());
        return ResponseEntity.status(response.statusCode()).body(response.body());
    }

    private ResponseEntity<String> postAs(String path, Object body, String accessToken) {
        return send(HttpMethod.POST, path, body, accessToken);
    }

    private ResponseEntity<String> send(HttpMethod method, String path, Object body, String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (accessToken != null) headers.setBearerAuth(accessToken);
        return http.exchange(uri(path), method, new HttpEntity<>(body, headers), String.class);
    }

    private String uri(String path) { return "http://localhost:" + port + path; }

    private JsonNode json(ResponseEntity<String> response) throws Exception {
        return objectMapper.readTree(response.getBody());
    }
}
