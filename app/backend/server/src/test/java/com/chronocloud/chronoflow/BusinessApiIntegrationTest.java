package com.chronocloud.chronoflow;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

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
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"APP_ENV=test", "DEV_OTP=123456", "SMS_PROVIDER=", "ALIYUN_SMS_ACCESS_KEY_ID=",
                "ALIYUN_SMS_ACCESS_KEY_SECRET=", "ALIYUN_SMS_SIGN_NAME=", "ALIYUN_SMS_TEMPLATE_CODE=",
                "MAIL_PROVIDER=", "ALIYUN_DM_ACCESS_KEY_ID=", "ALIYUN_DM_ACCESS_KEY_SECRET=",
                "ALIYUN_DM_ACCOUNT_NAME=", "ALIYUN_DM_FROM_ALIAS=", "EMAIL_SMTP_HOST=",
                "EMAIL_SMTP_USERNAME=", "EMAIL_SMTP_PASSWORD=", "EMAIL_FROM=",
                "OSS_ACCESS_KEY_ID=", "OSS_ACCESS_KEY_SECRET=", "ALIYUN_CLOUDAUTH_ACCESS_KEY_ID=",
                "ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET=", "REALNAME_DATA_KEY=UNLUb1ju-iH0DdMHEdz6tslo_qngA9X2GZzP0OG49Ko=",
                "chronoflow.retention.enabled=true", "chronoflow.retention.batch-size=2",
                "SENSITIVE_DATA_ACTIVE_KEY=test", "SENSITIVE_DATA_KEYS=test=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
                "SENSITIVE_CONTACT_INDEX_KEY=AQIDBAUGBwgJCgsMDQ4PEBESExQVFhcYGRobHB0eHyA="})
class BusinessApiIntegrationTest {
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

    @org.junit.jupiter.api.AfterAll
    static void stopDatabase() { if (postgres != null) postgres.stop(); }

    @LocalServerPort
    int port;

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired com.chronocloud.chronoflow.todo.mapper.TodoMapper todoMapper;
    @Autowired com.chronocloud.chronoflow.event.mapper.EventMapper eventMapper;
    @Autowired com.chronocloud.chronoflow.auth.mapper.SmsOutboxMapper smsOutboxMapper;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AvatarMapper avatarRepository;
    @Autowired com.chronocloud.chronoflow.auth.mapper.RealNameMapper realNameRepository;
    @Autowired JwtEncoder jwtEncoder;
    @Autowired JwtDecoder jwtDecoder;
    @Autowired ObjectMapper objectMapper;
    @Autowired com.chronocloud.chronoflow.common.security.ContactData contacts;
    @Autowired com.chronocloud.chronoflow.common.security.SensitiveRecordCodec sensitiveRecords;
    @Autowired com.chronocloud.chronoflow.auth.service.UserTokenVersions userTokenVersions;
    @Autowired com.chronocloud.chronoflow.auth.service.AdminTokenVersions adminTokenVersions;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AuthMapper authMapper;
    @Autowired com.chronocloud.chronoflow.auth.service.VerificationChallengeService verificationChallenges;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AvatarCleanupMapper avatarCleanups;
    @Value("${chronoflow.jwt-secret}") String configuredSecret;

    @BeforeEach
    void clearRows() {
        jdbc.update("DELETE FROM sms_outbox");
        jdbc.update("DELETE FROM personal_password_attempts");
        jdbc.update("DELETE FROM user_login_passwords");
        jdbc.update("DELETE FROM audit_logs");
        jdbc.update("DELETE FROM admin_audits");
        jdbc.update("DELETE FROM admin_accounts");
        jdbc.update("DELETE FROM avatar_upload_intents");
        jdbc.update("DELETE FROM avatar_object_cleanups");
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
        jdbc.update("DELETE FROM push_devices");
        jdbc.update("DELETE FROM users");
        jdbc.update("DELETE FROM chronoflow_number_claims");
    }

    @Test
    void returningInsertsAreNotReusedFromMybatisSessionCache() {
        long userId = createUser("13800139887");
        var transaction = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        transaction.executeWithoutResult(status -> {
            assertNotEquals(authMapper.nextUserId(), authMapper.nextUserId());
            assertNotEquals(eventMapper.nextId(), eventMapper.nextId());
            assertNotEquals(smsOutboxMapper.nextId(), smsOutboxMapper.nextId());
            long firstId = todoMapper.nextId(), secondId = todoMapper.nextId();
            long first = todoMapper.create(firstId, userId, false, null, sensitiveRecords.encryptTodo(userId, Long.toString(firstId), new com.chronocloud.chronoflow.common.security.SensitiveRecordCodec.TodoValues("same", null, null, null)));
            long second = todoMapper.create(secondId, userId, false, null, sensitiveRecords.encryptTodo(userId, Long.toString(secondId), new com.chronocloud.chronoflow.common.security.SensitiveRecordCodec.TodoValues("same", null, null, null)));
            assertNotEquals(first, second);
        });
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM todos WHERE user_id=?", Integer.class, userId));
    }

    @Test
    void databaseConstraintsRejectNewPlaintextWrites() {
        long userId = createUser("13800139888");
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> jdbc.update("UPDATE users SET phone='13800139888' WHERE id=?", userId));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> jdbc.update("INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at,protected_payload) VALUES (?,'plaintext',now(),'[]',now(),now(),'cf1.test.x')", userId));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> jdbc.update("INSERT INTO todos(user_id,title,completed,created_at,protected_payload) VALUES (?,'',false,now(),'plaintext')", userId));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> jdbc.update("INSERT INTO event_batch_requests(user_id,request_id,payload_hash,event_ids) VALUES (?,'test',repeat('a',64),'[]')", userId));
    }

    @Test
    void mybatisMapsAvatarAndIdentityRecordsWithNullableFields() {
        long userId = createUser("13800139888");
        OffsetDateTime expiry = OffsetDateTime.now(ZoneOffset.UTC).plusHours(1).withNano(0);
        avatarRepository.createIntent("intent-test", userId, "avatars/example.jpg", 123, expiry);
        var intent = avatarRepository.lockIntent("intent-test", userId).getFirst();
        assertEquals("avatars/example.jpg", intent.key());
        assertEquals(123, intent.size());
        assertEquals(expiry.toInstant(), intent.expires().toInstant());
        assertNull(intent.completed());
        assertTrue(avatarRepository.lockIntent("intent-test", userId + 1).isEmpty());

        realNameRepository.savePending(userId, "certify-test", "ZW5jcnlwdGVkLW5hbWU=", "ZW5jcnlwdGVkLWlk", "a".repeat(64));
        var identity = realNameRepository.verification(userId);
        assertEquals("certify-test", identity.certifyId());
        assertFalse(identity.verified());
        realNameRepository.markVerified(userId);
        assertTrue(realNameRepository.verification(userId).verified());
    }

    @Test
    void verificationChecksPolicyBoundsBeforeConsumingOtpThenIssuesCompatibleThirtyDayToken() throws Exception {
        String phone = "13800139001";
        issueCode(phone, "123456", Instant.now().plusSeconds(300));

        ResponseEntity<String> policyTooLong = post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", true,
                "legal_policy_version", "x".repeat(33)));
        assertEquals(422, policyTooLong.getStatusCode().value());
        assertTrue(json(policyTooLong).path("detail").isArray());
        assertEquals("legal_policy_version", json(policyTooLong).path("detail").get(0).path("loc").get(1).asText());
        assertEquals(422, post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "legal_policy_version", "1.0")).getStatusCode().value());
        assertEquals(400, post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", false,
                "legal_policy_version", "1.0")).getStatusCode().value());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));

        ResponseEntity<String> response = post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", true, "legal_policy_version", "1.0"));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        JsonNode payload = json(response);
        String generatedNumber = jdbc.queryForObject("SELECT chronoflow_number FROM users WHERE phone_index=?", String.class, contacts.phoneIndex(phone));
        assertTrue(generatedNumber.matches("[A-Za-z0-9]{9}"));
        assertTrue(generatedNumber.matches(".*[A-Za-z].*"));
        assertTrue(generatedNumber.matches(".*[0-9].*"));
        assertEquals("bearer", payload.path("token_type").asText());
        assertEquals(phone, payload.path("user").path("phone").asText());
        String userToken = payload.path("access_token").asText();
        String number = json(get("/auth/me", userToken)).path("chronoflow_number").asText();
        assertEquals(generatedNumber, number);
        Jwt jwt = jwtDecoder.decode(payload.path("access_token").asText());
        assertEquals(Long.toString(payload.path("user").path("id").asLong()), jwt.getSubject());
        assertEquals("user", jwt.getClaimAsString("type"));
        assertEquals(30L * 24 * 60 * 60, jwt.getExpiresAt().getEpochSecond() - jwt.getIssuedAt().getEpochSecond(), 2L);
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
    }

    @Test
    void newSmsOrPasswordLoginInvalidatesEarlierSessions() throws Exception {
        String phone = "13800139888";
        long user = createUser(phone);
        String password = "correct-password-123";
        jdbc.update("INSERT INTO user_login_passwords(user_id,password_hash) VALUES (?,?)", user,
                new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password));
        issueCode(phone, "123456", Instant.now().plusSeconds(300));
        var firstLogin = post("/auth/verify", verifyBody(phone, "123456"));
        assertEquals(200, firstLogin.getStatusCode().value(), firstLogin.getBody());
        String first = json(firstLogin).path("access_token").asText();
        assertEquals(200, get("/auth/me", first).getStatusCode().value());

        var passwordLogin = post("/auth/password", Map.of("phone", phone, "password", password,
                "age_confirmed", true, "legal_policy_version", "1.0"));
        assertEquals(200, passwordLogin.getStatusCode().value(), passwordLogin.getBody());
        String second = json(passwordLogin).path("access_token").asText();
        var replaced = get("/auth/me", first);
        assertEquals(401, replaced.getStatusCode().value());
        assertEquals("session_invalid", json(replaced).path("code").asText());
        assertEquals(200, get("/auth/me", second).getStatusCode().value());

        assertEquals(401, post("/auth/password", Map.of("phone", phone, "password", "wrong-password",
                "age_confirmed", true, "legal_policy_version", "1.0")).getStatusCode().value());
        assertEquals(200, get("/auth/me", second).getStatusCode().value());
        issueCode(phone, "654321", Instant.now().plusSeconds(300));
        var thirdLogin = post("/auth/verify", verifyBody(phone, "654321"));
        assertEquals(200, thirdLogin.getStatusCode().value(), thirdLogin.getBody());
        assertEquals(401, get("/auth/me", second).getStatusCode().value());
        assertEquals(200, get("/auth/me", json(thirdLogin).path("access_token").asText()).getStatusCode().value());
    }

    @Test
    void concurrentSmsAndPasswordLoginsLeaveOnlyOneSessionValid() throws Exception {
        String phone = "13800139889", password = "correct-password-123";
        long user = createUser(phone);
        jdbc.update("INSERT INTO user_login_passwords(user_id,password_hash) VALUES (?,?)", user,
                new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password));
        issueCode(phone, "123456", Instant.now().plusSeconds(300));
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var sms = executor.submit(() -> { ready.countDown(); start.await(); return post("/auth/verify", verifyBody(phone, "123456")); });
            var passwordAttempt = executor.submit(() -> { ready.countDown(); start.await(); return post("/auth/password", Map.of(
                    "phone", phone, "password", password, "age_confirmed", true, "legal_policy_version", "1.0")); });
            assertTrue(ready.await(5, java.util.concurrent.TimeUnit.SECONDS));
            start.countDown();
            var first = sms.get(20, java.util.concurrent.TimeUnit.SECONDS);
            var second = passwordAttempt.get(20, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(200, first.getStatusCode().value(), first.getBody());
            assertEquals(200, second.getStatusCode().value(), second.getBody());
            int firstStatus = get("/auth/me", json(first).path("access_token").asText()).getStatusCode().value();
            int secondStatus = get("/auth/me", json(second).path("access_token").asText()).getStatusCode().value();
            assertTrue(firstStatus == 200 && secondStatus == 401 || firstStatus == 401 && secondStatus == 200,
                    firstStatus + ", " + secondStatus);
        }
    }

    @Test
    void requestedOtpIsStoredWithPythonCompatibleDigestAndRateLimited() throws Exception {
        ResponseEntity<String> issued = post("/auth/request-code", Map.of("phone", "13800139010"));
        assertEquals(200, issued.getStatusCode().value(), issued.getBody());
        JsonNode payload = json(issued);
        assertEquals("123456", payload.path("development_code").asText());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
        assertEquals(429, postOnce("/auth/request-code", Map.of("phone", "13800139010")).getStatusCode().value());
        ResponseEntity<String> login = post("/auth/verify", verifyBody("13800139010", "123456"));
        assertEquals(200, login.getStatusCode().value(), login.getBody());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
    }

    @Test
    void otpRateLimitUsesForwardedClientAddressInsteadOfProxyAddress() throws Exception {
        for (String pair : List.of("13800139031:198.51.100.31", "13800139032:198.51.100.32")) {
            String[] values = pair.split(":");
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-Forwarded-For", values[1]);
            ResponseEntity<String> response = http.exchange(uri("/auth/request-code"), HttpMethod.POST,
                    new HttpEntity<>(Map.of("phone", values[0]), headers), String.class);
            assertEquals(200, response.getStatusCode().value(), response.getBody());
        }
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(DISTINCT ip_key) FROM verification_sends", Integer.class));
    }

    @Test
    void emailBindingUsesOtpChallengesAndEnforcesUniqueOwnership() throws Exception {
        long userId=createUser("13800139013");
        String userToken=token(userId,null,Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> invalid=send(HttpMethod.POST,"/auth/email/request-code",Map.of("email","bad"),userToken);
        assertEquals(422,invalid.getStatusCode().value());
        ResponseEntity<String> issued=send(HttpMethod.POST,"/auth/email/request-code",Map.of("email"," Owner@Example.test "),userToken);
        assertEquals(200,issued.getStatusCode().value(),issued.getBody());
        String code=json(issued).path("development_code").asText(); assertEquals("123456",code);
        ResponseEntity<String> verified=send(HttpMethod.POST,"/auth/email/verify",Map.of("email","owner@example.test","code",code),userToken);
        assertEquals(200,verified.getStatusCode().value(),verified.getBody());
        String encryptedEmail = jdbc.queryForObject("SELECT email FROM email_bindings WHERE user_id=?",String.class,userId);
        assertNotEquals("owner@example.test", encryptedEmail);
        assertEquals("owner@example.test", contacts.decryptEmail(userId, encryptedEmail));
        long other=createUser("13800139014");
        assertEquals(409,send(HttpMethod.POST,"/auth/email/request-code",Map.of("email","owner@example.test"),token(other,null,Instant.now().plusSeconds(3600),true)).getStatusCode().value());
    }

    @Test
    void concurrentEmailBindingsReturnConflictWithoutCorruptingIndexes() throws Exception {
        long first = createUser("13800139921"), second = createUser("13800139922");
        String firstToken = token(first, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(second, null, Instant.now().plusSeconds(3600), true);
        String email = "shared@example.test";
        assertEquals(200, send(HttpMethod.POST, "/auth/email/request-code", Map.of("email", email), firstToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.POST, "/auth/email/request-code", Map.of("email", email), secondToken).getStatusCode().value());
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var one = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/auth/email/verify", Map.of("email", email, "code", "123456"), firstToken); });
            var two = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/auth/email/verify", Map.of("email", email, "code", "123456"), secondToken); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            int a = one.get(15, TimeUnit.SECONDS).getStatusCode().value(), b = two.get(15, TimeUnit.SECONDS).getStatusCode().value();
            assertTrue(a == 200 && b == 409 || a == 409 && b == 200, a + ", " + b);
        }
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM email_bindings WHERE email_index=?", Integer.class, contacts.emailIndex(email)));
    }

    @Test
    void concurrentPhoneChangesReturnConflictWithoutCorruptingIndexes() throws Exception {
        String phone1 = "13800139923", phone2 = "13800139924", target = "13800139925";
        long first = createUser(phone1), second = createUser(phone2);
        String firstToken = token(first, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(second, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime expires = OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(5);
        for (var entry : List.of(Map.entry(first, phone1), Map.entry(second, phone2))) {
            String currentKey = hmac("phone-change-current:" + entry.getKey() + ":" + entry.getValue());
            String targetKey = hmac("phone-change-new:" + entry.getKey() + ":" + target);
            jdbc.update("INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES (?,?,?,0),(?,?,?,0)",
                    currentKey, hmac(currentKey + ":111111"), expires, targetKey, hmac(targetKey + ":222222"), expires);
        }
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        var body = Map.of("phone", target, "current_code", "111111", "new_code", "222222");
        try (var executor = Executors.newFixedThreadPool(2)) {
            var one = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/auth/phone-change/verify", body, firstToken); });
            var two = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/auth/phone-change/verify", body, secondToken); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            int a = one.get(15, TimeUnit.SECONDS).getStatusCode().value(), b = two.get(15, TimeUnit.SECONDS).getStatusCode().value();
            assertTrue(a == 200 && b == 409 || a == 409 && b == 200, a + ", " + b);
        }
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM users WHERE phone_index=?", Integer.class, contacts.phoneIndex(target)));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM user_phone_fragments WHERE fragment_index=?", Integer.class, contacts.phoneFragment(target)));
    }

    @Test
    void wrongExpiredLimitedAndReusedCodesAreRejected() throws Exception {
        String phone = "13800139002";
        issueCode(phone, "654321", Instant.now().plusSeconds(300));
        for (int attempt = 0; attempt < 5; attempt++) {
            assertEquals(401, post("/auth/verify", verifyBody(phone, "111111")).getStatusCode().value());
        }
        assertEquals(5, jdbc.queryForObject("SELECT attempts FROM verification_challenges", Integer.class));
        // TestRestTemplate's Apache client retries 429 responses; use the JDK client to
        // assert the first response because retrying correctly observes the consumed challenge.
        assertEquals(429, postOnce("/auth/verify", verifyBody(phone, "654321")).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
        assertEquals(401, post("/auth/verify", verifyBody(phone, "654321")).getStatusCode().value());

        issueCode(phone, "123456", Instant.now().minusSeconds(5));
        ResponseEntity<String> expired = post("/auth/verify", verifyBody(phone, "123456"));
        assertEquals(401, expired.getStatusCode().value());
        assertEquals("验证码无效或已过期", json(expired).path("detail").asText());
    }

    @Test
    void adminTokensRequireExpiry() throws Exception {
        long adminId = createAdmin("super_admin", null);
        assertEquals(401, get("/admin/me", token(adminId, "admin", null, true)).getStatusCode().value());
        assertEquals(200, get("/admin/me", token(adminId, "admin", Instant.now().plusSeconds(3600), true)).getStatusCode().value());
    }

    @Test
    void adminLogoutRevokesOnlyTheCurrentToken() {
        long adminId = createAdmin("super_admin", null);
        String first = token(adminId, "admin", Instant.now().plusSeconds(3600), true);
        String second = token(adminId, "admin", Instant.now().plusSeconds(7200), true);
        assertEquals(200, get("/admin/me", first).getStatusCode().value());
        assertEquals(200, postAs("/admin/logout", null, first).getStatusCode().value());
        assertEquals(401, get("/admin/me", first).getStatusCode().value());
        assertEquals(200, get("/admin/me", second).getStatusCode().value());
    }

    @Test
    void tokenTypeExpiryLogoutAndDisabledStateAreEnforced() throws Exception {
        long userId = createUser("13800139003");
        String normal = token(userId, null, Instant.now().plusSeconds(3600), true);
        assertEquals(200, get("/todos", normal).getStatusCode().value());

        assertEquals(401, get("/todos", token(userId, "admin", Instant.now().plusSeconds(3600), true)).getStatusCode().value());
        assertEquals(401, get("/todos", token(userId, null, Instant.now().minusSeconds(5), true)).getStatusCode().value());
        assertEquals(401, get("/todos", token(userId, null, Instant.now().plusSeconds(3600), false)).getStatusCode().value());

        HttpHeaders headers = bearer(normal);
        ResponseEntity<String> logout = http.exchange(uri("/auth/logout"), HttpMethod.POST,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, logout.getStatusCode().value(), logout.getBody());
        assertEquals(401, get("/todos", normal).getStatusCode().value());

        String activeToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        jdbc.update("UPDATE users SET disabled = true WHERE id = ?", userId);
        ResponseEntity<String> disabled = get("/todos", activeToken);
        assertEquals(403, disabled.getStatusCode().value());
        assertEquals("Account disabled", json(disabled).path("detail").asText());
    }

    @Test
    void authenticatedProfileReturnsCompatibleAccountFields() throws Exception {
        long userId = createUser("13800139009");
        ResponseEntity<String> response = get("/auth/me", token(userId, null, Instant.now().plusSeconds(3600), true));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        JsonNode body = json(response);
        assertEquals(userId, body.path("id").asLong());
        assertEquals("13800139009", body.path("phone").asText());
        assertEquals("9009用户", body.path("nickname").asText());
        assertTrue(body.path("real_name_status").asText().equals("unverified"));
        assertFalse(body.has("tenant"));
    }

    @Test
    void profileDecryptsPythonFernetIdentityAndMasksNumber() throws Exception {
        long userId = createUser("13800139020");
        jdbc.update("INSERT INTO real_name_verifications(user_id,verified,encrypted_name,encrypted_id_number,updated_at) VALUES (?,true,?,?,now())", userId,
                "gAAAAABrFmdm600ak0p0XRjgOjdikxT9JD5VI39mr9Avhur7UabsJZBlBCAl9qe-HbP1bd57cKGe3FAaIPLf4hk5C45wIIg8uQ==",
                "gAAAAABrFmdmSiXGL9JCrUhInNcVHNAC3MNf5W0Kzw1RpzRG7A8E6BC3sM-6zGpbtNGadd9n-wFym7YzHvp-r8SzKcGlOPphbueFc9yr1UzxkwElckqGngI=");
        ResponseEntity<String> response = get("/auth/me", token(userId, null, Instant.now().plusSeconds(3600), true));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals("张三", json(response).path("real_name").asText());
        assertEquals("110***********1234", json(response).path("real_name_id_number_masked").asText());
    }

    @Test
    void avatarDeletionQueuesTheExistingPrivateObject() throws Exception {
        long userId = createUser("13800139021");
        jdbc.update("UPDATE users SET avatar_key=? WHERE id=?", "avatars/users/21/old.jpg", userId);
        ResponseEntity<String> response = http.exchange(uri("/auth/profile/avatar"), HttpMethod.DELETE,
                new HttpEntity<>(null, bearer(token(userId, null, Instant.now().plusSeconds(3600), true))), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertTrue(json(response).path("avatar_url").isNull());
        assertNull(jdbc.queryForObject("SELECT avatar_key FROM users WHERE id=?", String.class, userId));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM avatar_object_cleanups WHERE object_key=?", Integer.class, "avatars/users/21/old.jpg"));
    }

    @Test
    void accountDeletionRemovesOwnedRecordsAndQueuesPrivateAvatarObjects() throws Exception {
        long userId=createUser("13800139011");
        jdbc.update("UPDATE users SET avatar_key='avatars/users/1/current.jpg' WHERE id=?",userId);
        insertTestTodo(userId, "owned");
        insertTestEvent(userId, "owned", null, null, "[]");
        jdbc.update("INSERT INTO email_bindings(user_id,email,email_index,verified_at) VALUES (?,?,?,now())",userId,contacts.encryptEmail(userId,"owner@example.test"),contacts.emailIndex("owner@example.test"));
        jdbc.update("INSERT INTO avatar_upload_intents(id,user_id,object_key,expected_size,expires_at) VALUES ('upload-1',?,'avatars/staging/1/upload.jpg',20,now()+interval '5 minutes')",userId);
        HttpHeaders headers=bearer(token(userId,null,Instant.now().plusSeconds(3600),true));
        ResponseEntity<String> response=http.exchange(uri("/auth/account"),HttpMethod.DELETE,new HttpEntity<>(null,headers),String.class);
        assertEquals(200,response.getStatusCode().value(),response.getBody());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE id=?",Integer.class,userId));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM todos WHERE user_id=?",Integer.class,userId));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?",Integer.class,userId));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM avatar_object_cleanups",Integer.class));
    }

    @Test
    void platformAccountManagementIsScopedAuditedAndNeverReturnsPersonalContent() throws Exception {
        long userId=createUser("13800139012");
        insertTestTodo(userId, "private todo");
        insertTestEvent(userId, "private event", null, null, "[]");
        long platformId=createAdmin("super_admin",null);
        long tenantAdminId=createAdmin("tenant_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        String tenantAdmin=token(tenantAdminId,"admin",Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> list=get("/platform/accounts?status=active&page=1&size=10",platform);
        assertEquals(200,list.getStatusCode().value(),list.getBody());
        JsonNode items=json(list).path("items"); assertEquals(1,items.size());
        assertEquals("138****9012",items.get(0).path("phone_masked").asText());
        ResponseEntity<String> fragment = get("/platform/accounts?q=9012", platform);
        assertEquals(200, fragment.getStatusCode().value(), fragment.getBody());
        assertEquals(1, json(fragment).path("total").asInt());
        assertEquals("138****9012", json(fragment).path("items").get(0).path("phone_masked").asText());
        assertEquals(0, json(get("/platform/accounts?q=9999", platform)).path("total").asInt());
        assertFalse(items.get(0).toString().contains("private todo"));
        assertEquals(403,get("/platform/accounts",tenantAdmin).getStatusCode().value());
        ResponseEntity<String> changed=http.exchange(uri("/platform/accounts/"+userId+"/status"),HttpMethod.PATCH,
                new HttpEntity<>(Map.of("disabled",true,"reason","用户请求停用"),bearer(platform)),String.class);
        assertEquals(200,changed.getStatusCode().value(),changed.getBody());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE target_id=? AND reason='用户请求停用'",Integer.class,Long.toString(userId)));
        assertEquals(403,get("/todos",token(userId,null,Instant.now().plusSeconds(3600),true)).getStatusCode().value());
    }

    @Test
    void chronoflowNumberIsVisibleUniqueAndCanChangeOncePerYear() throws Exception {
        long first = createUser("13800139901"), second = createUser("13800139902");
        String firstToken = token(first, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(second, null, Instant.now().plusSeconds(3600), true);
        assertEquals("test_" + first, json(get("/auth/me", firstToken)).path("chronoflow_number").asText());
        var changed = send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "New_Name"), firstToken);
        assertEquals(200, changed.getStatusCode().value(), changed.getBody());
        assertEquals("New_Name", json(get("/auth/me", firstToken)).path("chronoflow_number").asText());
        assertEquals(429, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "another_name"), firstToken).getStatusCode().value());
        assertEquals(409, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "New_Name"), secondToken).getStatusCode().value());
        assertEquals(422, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "a b"), secondToken).getStatusCode().value());
        long adminId = createAdmin("super_admin", null);
        var admin = token(adminId, "admin", Instant.now().plusSeconds(3600), true);
        var results = get("/platform/accounts?q=New_Name", admin);
        assertEquals(200, results.getStatusCode().value(), results.getBody());
        assertEquals("New_Name", json(results).path("items").get(0).path("chronoflow_number").asText());
        jdbc.update("UPDATE users SET chronoflow_number_changed_at=now()-interval '1 year 1 day' WHERE id=?", first);
        assertEquals(200, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "another_name"), firstToken).getStatusCode().value());
    }

    @Test
    void numberClaimsAreCaseSensitiveAndReleasedNumbersAreReserved() throws Exception {
        long first = createUser("13800139907"), second = createUser("13800139908");
        String firstToken = token(first, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(second, null, Instant.now().plusSeconds(3600), true);
        String original = "test_" + first;
        assertEquals(200, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "Alpha123X"), firstToken).getStatusCode().value());
        assertEquals(409, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", original), secondToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "alpha123X"), secondToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.DELETE, "/auth/account", Map.of(), firstToken).getStatusCode().value());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM chronoflow_number_claims WHERE number_key=? AND reserved_until > now()", Integer.class, "Alpha123X"));
        long third = createUser("13800139909");
        String thirdToken = token(third, null, Instant.now().plusSeconds(3600), true);
        assertEquals(409, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "Alpha123X"), thirdToken).getStatusCode().value());
        jdbc.update("UPDATE chronoflow_number_claims SET reserved_until=now()-interval '1 second' WHERE number_key=?", "Alpha123X");
        assertEquals(200, send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "Alpha123X"), thirdToken).getStatusCode().value());
    }

    @Test
    void concurrentNumberClaimsCannotBothSucceed() throws Exception {
        long first = createUser("13800139903"), second = createUser("13800139904");
        String firstToken = token(first, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(second, null, Instant.now().plusSeconds(3600), true);
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var one = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "same_account"), firstToken); });
            var two = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.PATCH, "/auth/profile/chronoflow-number", Map.of("number", "same_account"), secondToken); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            int a = one.get(15, TimeUnit.SECONDS).getStatusCode().value(), b = two.get(15, TimeUnit.SECONDS).getStatusCode().value();
            assertTrue(a == 200 && b == 409 || a == 409 && b == 200, a + ", " + b);
        }
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM users WHERE chronoflow_number='same_account'", Integer.class));
    }

    @Test
    void concurrentAdminDisablesAcrossBothApisLeaveAnActivePlatformAdmin() throws Exception {
        long firstId=createAdmin("super_admin",null), secondId=createAdmin("super_admin",null);
        String first=token(firstId,"admin",Instant.now().plusSeconds(3600),true);
        String second=token(secondId,"admin",Instant.now().plusSeconds(3600),true);
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        try (var executor=Executors.newFixedThreadPool(2)) {
            var one=executor.submit(()->{ ready.countDown();start.await();return send(HttpMethod.PATCH,"/platform/admins/"+secondId+"/status",Map.of("disabled",true,"reason","并发停用测试"),first); });
            var two=executor.submit(()->{ ready.countDown();start.await();return send(HttpMethod.PATCH,"/admin/admins/"+firstId+"/status",Map.of("disabled",true,"reason","并发停用测试"),second); });
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();
            int a=one.get(15,TimeUnit.SECONDS).getStatusCode().value(),b=two.get(15,TimeUnit.SECONDS).getStatusCode().value();
            assertTrue((a==200 && (b==400 || b==401 || b==403)) || (b==200 && (a==400 || a==401 || a==403)),a+", "+b);
        }
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM admin_accounts WHERE role='super_admin' AND disabled=false",Integer.class));
    }

    @Test
    void todosSupportCrudPartialPatchUserIsolationAndTimezoneLocationFields() throws Exception {
        long firstUser = createUser("13800139004");
        long secondUser = createUser("13800139005");
        String firstToken = token(firstUser, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(secondUser, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime dueAt = OffsetDateTime.parse("2026-12-08T09:30:00+08:00");

        assertEquals(422, send(HttpMethod.POST, "/todos", Map.of("title", "incomplete", "latitude", 30.0), firstToken).getStatusCode().value());

        ResponseEntity<String> created = send(HttpMethod.POST, "/todos", Map.of(
                "title", "my task", "completed", false, "due_at", dueAt.toString(),
                "place_name", "office", "latitude", 30.25, "longitude", 120.17), firstToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode item = json(created);
        long todoId = item.path("id").asLong();
        var storedTodo = jdbc.queryForMap("SELECT title,place_name,latitude,longitude,protected_payload FROM todos WHERE id=?", todoId);
        assertEquals("", storedTodo.get("title"));
        assertNull(storedTodo.get("place_name")); assertNull(storedTodo.get("latitude")); assertNull(storedTodo.get("longitude"));
        assertFalse(((String) storedTodo.get("protected_payload")).contains("my task"));
        assertEquals("my task", sensitiveRecords.decryptTodo(firstUser, Long.toString(todoId), (String) storedTodo.get("protected_payload")).title());
        assertEquals(firstUser, item.path("user_id").asLong());
        assertEquals("office", item.path("place_name").asText());
        assertEquals(30.25, item.path("latitude").asDouble(), 0.00001);
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(item.path("due_at").asText()).toInstant());

        ResponseEntity<String> patch = send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("completed", true), firstToken);
        assertEquals(200, patch.getStatusCode().value());
        assertEquals("my task", json(patch).path("title").asText());
        assertEquals(true, json(patch).path("completed").asBoolean());
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(json(patch).path("due_at").asText()).toInstant());
        assertEquals("office", json(patch).path("place_name").asText());
        assertEquals(422, send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("latitude", "invalid"), firstToken).getStatusCode().value());

        ResponseEntity<String> cleared = send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("due_at", ""), firstToken);
        // Invalid datetime must fail without modifying the persisted row.
        assertEquals(422, cleared.getStatusCode().value());
        ResponseEntity<String> keepDueAt = rawPatchNull("/todos/" + todoId, "due_at", firstToken);
        assertEquals(200, keepDueAt.getStatusCode().value());
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(json(keepDueAt).path("due_at").asText()).toInstant());

        assertEquals(200, get("/todos", firstToken).getStatusCode().value());
        assertEquals("[]", get("/todos", secondToken).getBody());
        ResponseEntity<String> foreign = send(HttpMethod.DELETE, "/todos/" + todoId, null, secondToken);
        assertEquals(404, foreign.getStatusCode().value());
        assertEquals("Todo not found", json(foreign).path("detail").asText());
        assertEquals(200, send(HttpMethod.DELETE, "/todos/" + todoId, null, firstToken).getStatusCode().value());
        assertEquals(404, send(HttpMethod.DELETE, "/todos/" + todoId, null, firstToken).getStatusCode().value());
    }

    @Test
    void concurrentPartialPatchesPreserveBothChanges() throws Exception {
        long userId = createUser("13800139006");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> created = send(HttpMethod.POST, "/todos", Map.of("title", "before", "completed", false), accessToken);
        long todoId = json(created).path("id").asLong();

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var titleChange = executor.submit(() -> concurrentPatch(ready, start, todoId, Map.of("title", "after"), accessToken));
            var completedChange = executor.submit(() -> concurrentPatch(ready, start, todoId, Map.of("completed", true), accessToken));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            assertEquals(200, titleChange.get(10, TimeUnit.SECONDS).getStatusCode().value());
            assertEquals(200, completedChange.get(10, TimeUnit.SECONDS).getStatusCode().value());
        }

        JsonNode result = json(get("/todos", accessToken)).get(0);
        assertEquals("after", result.path("title").asText());
        assertTrue(result.path("completed").asBoolean());
    }

    @Test
    void todoPatchNullFieldsKeepExistingValues() throws Exception {
        long userId = createUser("13800139111");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime dueAt = OffsetDateTime.parse("2026-12-08T09:30:00+08:00");
        ResponseEntity<String> created = send(HttpMethod.POST, "/todos", Map.of(
                "title", "keep me", "completed", false, "due_at", dueAt.toString(),
                "place_name", "office", "latitude", 30.25, "longitude", 120.17), accessToken);
        long todoId = json(created).path("id").asLong();

        var nulls = new java.util.LinkedHashMap<String, Object>();
        nulls.put("title", null);
        nulls.put("completed", null);
        nulls.put("due_at", null);
        nulls.put("place_name", null);
        nulls.put("latitude", null);
        nulls.put("longitude", null);
        nulls.put("attachment_ids", null);
        ResponseEntity<String> patched = send(HttpMethod.PATCH, "/todos/" + todoId, nulls, accessToken);
        assertEquals(200, patched.getStatusCode().value(), patched.getBody());
        JsonNode body = json(patched);
        assertEquals("keep me", body.path("title").asText());
        assertEquals(false, body.path("completed").asBoolean());
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(body.path("due_at").asText()).toInstant());
        assertEquals("office", body.path("place_name").asText());
        assertEquals(30.25, body.path("latitude").asDouble(), 0.00001);
    }

    @Test
    void batchIdempotencyNormalizesWhitespaceBeforeHashing() throws Exception {
        long user = createUser("13800139901");
        String access = token(user, null, Instant.now().plusSeconds(3600), true);
        var padded = new java.util.LinkedHashMap<String, Object>();
        padded.put("title", "  会议  ");
        padded.put("start_at", "2027-02-01T09:00:00+08:00");
        var canonical = new java.util.LinkedHashMap<String, Object>();
        canonical.put("title", "会议");
        canonical.put("start_at", "2027-02-01T09:00:00+08:00");
        var first = send(HttpMethod.POST, "/events/batch",
                Map.of("request_id", "batch-normalize-123456789", "events", List.of(padded)), access);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        var second = send(HttpMethod.POST, "/events/batch",
                Map.of("request_id", "batch-normalize-123456789", "events", List.of(canonical)), access);
        assertEquals(200, second.getStatusCode().value(), second.getBody());
        assertEquals(json(first).get(0).path("id"), json(second).get(0).path("id"));
    }

    @Test
    void eventBatchIsAtomicAndIdempotent() throws Exception {
        long user = createUser("13800139821");
        long other = createUser("13800139822");
        String access = token(user, null, Instant.now().plusSeconds(3600), true);
        String otherAccess = token(other, null, Instant.now().plusSeconds(3600), true);
        var first = Map.of("title", "会议", "start_at", "2027-01-01T09:00:00+08:00");
        var second = Map.of("title", "复盘", "start_at", "2027-01-02T10:00:00+08:00");
        var payload = Map.of("request_id", "batch-request-123456789", "events", List.of(first, second));
        var created = send(HttpMethod.POST, "/events/batch", payload, access);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        assertEquals(2, json(created).size());
        var replay = send(HttpMethod.POST, "/events/batch", payload, access);
        assertEquals(200, replay.getStatusCode().value());
        assertEquals(json(created).get(0).path("id"), json(replay).get(0).path("id"));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        assertEquals(409, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-123456789", "events", List.of(first)), access).getStatusCode().value());
        assertEquals(200, send(HttpMethod.POST, "/events/batch", payload, otherAccess).getStatusCode().value());
        var invalid = Map.of("title", "错误地点", "start_at", "2027-01-02T10:00:00+08:00", "latitude", 30.0);
        assertEquals(422, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-failure-123", "events", List.of(first, invalid)), access).getStatusCode().value());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM event_batch_requests WHERE user_id=? AND request_id=?", Integer.class, user, "batch-request-failure-123"));
        var concurrent = Map.of("request_id", "batch-request-concurrent-123", "events", List.of(first, second));
        var ready = new CountDownLatch(2); var start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var one = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/events/batch", concurrent, access); });
            var two = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/events/batch", concurrent, access); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            var responseOne = one.get(15, TimeUnit.SECONDS); var responseTwo = two.get(15, TimeUnit.SECONDS);
            assertEquals(200, responseOne.getStatusCode().value(), responseOne.getBody());
            assertEquals(200, responseTwo.getStatusCode().value(), responseTwo.getBody());
            assertEquals(json(responseOne).get(0).path("id"), json(responseTwo).get(0).path("id"));
        }
        assertEquals(4, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM event_batch_requests WHERE user_id=? AND payload_hash NOT LIKE 'cf1.%'", Integer.class, user));
        long attachment = insertAttachment(user, "agenda.txt", "text/plain");
        var attached = Map.of("title", "附件日程", "start_at", "2027-01-03T10:00:00+08:00", "attachment_ids", List.of(attachment), "reminder_minutes", 15,
                "recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 3));
        var withAttachment = Map.of("request_id", "batch-request-attachment-123", "events", List.of(attached));
        var result = send(HttpMethod.POST, "/events/batch", withAttachment, access);
        assertEquals(200, result.getStatusCode().value(), result.getBody());
        assertEquals(0, json(result).get(0).path("attachments").size());
        assertEquals(15, json(result).get(0).path("reminder_minutes").asInt());
        assertEquals("week", json(result).get(0).path("recurrence").path("unit").asText());
        assertNull(jdbc.queryForObject("SELECT event_id FROM attachments WHERE id=?", Long.class, attachment));
        var replayAttachment = send(HttpMethod.POST, "/events/batch", withAttachment, access);
        assertEquals(0, json(replayAttachment).get(0).path("attachments").size());
        assertNull(jdbc.queryForObject("SELECT event_id FROM attachments WHERE id=?", Long.class, attachment));
        long unbound = insertAttachment(user, "unbound.txt", "text/plain");
        var rollbackFirst = Map.of("title", "回滚附件", "start_at", "2027-01-03T10:00:00+08:00", "attachment_ids", List.of(unbound));
        assertEquals(422, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-attachment-failure-123", "events", List.of(rollbackFirst, invalid)), access).getStatusCode().value());
        assertNull(jdbc.queryForObject("SELECT event_id FROM attachments WHERE id=?", Long.class, unbound));
    }

    @Test
    void eventsCrudTimezoneRangeRecurrenceSkipAndOwnership() throws Exception {
        long firstId = createUser("13800139008");
        long secondId = createUser("13800139009");
        String firstToken = token(firstId, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(secondId, null, Instant.now().plusSeconds(3600), true);
        Map<String, Object> eventBody = Map.of(
                "title", "  planning  ", "start_at", "2026-12-08T09:30:00+08:00",
                "notes", "notes", "place_name", "office", "address", "Hangzhou",
                "latitude", 30.25, "longitude", 120.17,
                "recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 4, "ignored", "compat"),
                "reminder_minutes", 15);
        ResponseEntity<String> created = send(HttpMethod.POST, "/events", eventBody, firstToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode event = json(created);
        long eventId = event.path("id").asLong();
        var storedEvent = jdbc.queryForMap("SELECT title,notes,place_name,address,latitude,longitude,protected_payload FROM events WHERE id=?", eventId);
        assertEquals("", storedEvent.get("title")); assertNull(storedEvent.get("notes"));
        assertNull(storedEvent.get("place_name")); assertNull(storedEvent.get("address"));
        assertNull(storedEvent.get("latitude")); assertNull(storedEvent.get("longitude"));
        assertEquals("notes", sensitiveRecords.decryptEvent(firstId, Long.toString(eventId), (String) storedEvent.get("protected_payload")).notes());
        assertEquals("planning", event.path("title").asText());
        assertEquals("week", event.path("recurrence").path("unit").asText());
        assertFalse(event.path("recurrence").has("ignored"));
        assertEquals(30.25, event.path("latitude").asDouble());

        assertEquals(1, json(get("/events?start=2026-12-08T00:00:00Z&end=2026-12-09T00:00:00Z", firstToken)).size());
        assertEquals(0, json(get("/events?start=2026-12-09T00:00:00Z", firstToken)).size());
        assertEquals(0, json(get("/events", secondToken)).size());

        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-02-30"), firstToken).getStatusCode().value());
        assertEquals("[]", json(get("/events", firstToken)).get(0).path("skipped_dates").toString());
        ResponseEntity<String> skipped = send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-15"), firstToken);
        assertEquals(200, skipped.getStatusCode().value());
        assertTrue(json(get("/events", firstToken)).get(0).path("skipped_dates").toString().contains("2026-12-15"));
        send(HttpMethod.POST, "/events/" + eventId + "/skip", Map.of("date", "2026-12-15", "skipped", false), firstToken);
        assertEquals("[]", json(get("/events", firstToken)).get(0).path("skipped_dates").toString());

        assertEquals(404, send(HttpMethod.PUT, "/events/" + eventId, eventBody, secondToken).getStatusCode().value());
        assertEquals(404, send(HttpMethod.DELETE, "/events/" + eventId, null, secondToken).getStatusCode().value());
        Map<String, Object> blankPlace = Map.of("title", "optional place", "start_at", "2026-12-08T01:30:00Z", "place_name", "   ");
        ResponseEntity<String> optionalPlace = send(HttpMethod.POST, "/events", blankPlace, firstToken);
        assertEquals(200, optionalPlace.getStatusCode().value(), optionalPlace.getBody());
        assertTrue(json(optionalPlace).path("place_name").isNull());
        assertTrue(json(optionalPlace).path("latitude").isNull());
        // Coordinates without a name, or only one coordinate, remain invalid.
        assertEquals(422, send(HttpMethod.POST, "/events",
                Map.of("title", "partial coords", "start_at", "2026-12-08T01:30:00Z", "latitude", 30.25),
                firstToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId,
                Map.of("title", "updated", "start_at", "2026-12-08T01:30:00Z", "place_name", "office", "latitude", 30.25, "longitude", 120.17), firstToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.DELETE, "/events/" + eventId, null, firstToken).getStatusCode().value());
    }

    @Test
    void eventAttachmentsBindReplacePreserveClearAndDelete() throws Exception {
        long userId = createUser("13800139101");
        long otherId = createUser("13800139102");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        long photo = insertAttachment(userId, "photo.jpg", "image/jpeg");
        long document = insertAttachment(userId, "contract.pdf", "application/pdf");

        ResponseEntity<String> created = send(HttpMethod.POST, "/events",
                eventAttachmentBody(List.of(photo, document)), accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode event = json(created);
        long eventId = event.path("id").asLong();
        assertEquals(2, event.path("attachments").size());
        assertTrue(event.path("attachments").get(0).path("image").asBoolean());
        assertTrue(event.path("attachments").get(0).path("url").isNull());
        assertEquals("contract.pdf", event.path("attachments").get(1).path("file_name").asText());

        JsonNode listed = json(get("/events", accessToken)).get(0);
        assertEquals(2, listed.path("attachments").size());

        // Old clients do not send attachment_ids: PUT must preserve them.
        JsonNode preserved = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(null), accessToken));
        assertEquals(2, preserved.path("attachments").size());

        // Explicit [] removes every attachment and queues its object.
        JsonNode cleared = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of()), accessToken));
        assertEquals(0, cleared.path("attachments").size());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE event_id=?", Integer.class, eventId));
        assertEquals(2, jdbc.queryForObject(
                "SELECT COUNT(*) FROM attachment_object_cleanups WHERE object_key LIKE 'attachments/users/%'",
                Integer.class));

        long replacement = insertAttachment(userId, "note.txt", "text/plain");
        JsonNode replaced = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of(replacement)), accessToken));
        assertEquals(1, replaced.path("attachments").size());

        long foreign = insertAttachment(otherId, "foreign.pdf", "application/pdf");
        assertEquals(422, send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of(foreign)), accessToken).getStatusCode().value());

        List<Long> six = java.util.stream.LongStream.range(0, 6)
                .mapToObj(index -> insertAttachment(userId, "many-" + index + ".txt", "text/plain"))
                .toList();
        assertEquals(422, send(HttpMethod.POST, "/events",
                eventAttachmentBody(six), accessToken).getStatusCode().value());

        assertEquals(200, send(HttpMethod.DELETE, "/events/" + eventId, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE event_id=?", Integer.class, eventId));
    }

    @Test
    void todoAttachmentsCreatePatchClearDeleteAndIsolation() throws Exception {
        long userId = createUser("13800139103");
        long otherId = createUser("13800139104");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        long first = insertAttachment(userId, "todo.jpg", "image/jpeg");

        ResponseEntity<String> created = send(HttpMethod.POST, "/todos",
                Map.of("title", "with attachment", "completed", false, "attachment_ids", List.of(first)), accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        long todoId = json(created).path("id").asLong();
        assertEquals(1, json(created).path("attachments").size());

        // Attachment-only PATCH must not be swallowed by the empty-update path.
        JsonNode cleared = json(send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of()), accessToken));
        assertEquals(0, cleared.path("attachments").size());
        assertEquals("with attachment", cleared.path("title").asText());
        assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(*) FROM attachment_object_cleanups WHERE object_key LIKE 'attachments/users/%'",
                Integer.class));

        JsonNode preserved = json(rawPatchNull("/todos/" + todoId, "attachment_ids", accessToken));
        assertEquals(0, preserved.path("attachments").size());

        long second = insertAttachment(userId, "todo.pdf", "application/pdf");
        JsonNode bound = json(send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of(second)), accessToken));
        assertEquals(1, bound.path("attachments").size());
        assertEquals(409, send(HttpMethod.DELETE, "/attachments/" + second, null, accessToken).getStatusCode().value());

        long unbound = insertAttachment(userId, "unused.txt", "text/plain");
        assertEquals(200, send(HttpMethod.DELETE, "/attachments/" + unbound, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE id=?", Integer.class, unbound));

        long foreign = insertAttachment(otherId, "other.pdf", "application/pdf");
        assertEquals(422, send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of(foreign)), accessToken).getStatusCode().value());
        assertEquals(404, get("/attachments/" + second + "/url", token(otherId, null,
                Instant.now().plusSeconds(3600), true)).getStatusCode().value());
        assertEquals(503, get("/attachments/" + second + "/url", accessToken).getStatusCode().value());
        assertEquals(503, send(HttpMethod.POST, "/attachments/upload-url",
                Map.of("file_name", "a.pdf", "content_type", "application/pdf", "size_bytes", 100),
                accessToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.DELETE, "/todos/" + todoId, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE todo_id=?", Integer.class, todoId));
    }

    @Test
    void accountDeletionQueuesAttachmentObjectsBeforeRemovingRows() throws Exception {
        long userId = createUser("13800139105");
        long eventId = insertTestEvent(userId, "owned", null, null, "[]");
        insertAttachment(userId, "bound.pdf", "application/pdf", eventId, null);
        insertAttachment(userId, "loose.jpg", "image/jpeg");
        jdbc.update("INSERT INTO attachment_upload_intents(id,user_id,object_key,file_name,content_type,expected_size,expires_at) "
                + "VALUES ('attachment-intent-1',?,'attachments/staging/1/pending.upload','pending.jpg','image/jpeg',20,now()+interval '5 minutes')",
                userId);
        HttpHeaders headers = bearer(token(userId, null, Instant.now().plusSeconds(3600), true));
        ResponseEntity<String> response = http.exchange(uri("/auth/account"), HttpMethod.DELETE,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE user_id=?", Integer.class, userId));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachment_upload_intents WHERE user_id=?", Integer.class, userId));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM attachment_object_cleanups", Integer.class));
    }

    private Map<String, Object> eventAttachmentBody(List<Long> attachmentIds) {
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "with attachments");
        body.put("start_at", "2026-12-08T09:30:00+08:00");
        body.put("place_name", "office");
        body.put("latitude", 30.25);
        body.put("longitude", 120.17);
        if (attachmentIds != null) body.put("attachment_ids", attachmentIds);
        return body;
    }

    private long insertAttachment(long userId, String fileName, String contentType) {
        return insertAttachment(userId, fileName, contentType, null, null);
    }

    private long insertAttachment(long userId, String fileName, String contentType, Long eventId, Long todoId) {
        String uploadId = java.util.UUID.randomUUID().toString();
        String objectKey = "attachments/users/" + userId + "/" + uploadId + ".bin";
        return jdbc.queryForObject("INSERT INTO attachments(user_id,event_id,todo_id,upload_id,object_key,file_name,content_type,size_bytes,created_at) "
                + "VALUES (?,?,?,?,?,?,?,100,now()) RETURNING id", Long.class,
                userId, eventId, todoId, uploadId, objectKey, fileName, contentType);
    }

    @Test
    void nicknameUpdateTrimsAndEnforcesThreeDayCooldown() throws Exception {
        long userId = createUser("13800139010");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> changed = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "  小明  "), accessToken);
        assertEquals(200, changed.getStatusCode().value());
        assertEquals("小明", json(changed).path("nickname").asText());
        ResponseEntity<String> cooldown = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "小红"), accessToken);
        assertEquals(429, cooldown.getStatusCode().value());
        ResponseEntity<String> tooLong = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "这是一个超过二十个字符长度的昵称字段请继续补充几个字"), token(createUser("13800139011"), null, Instant.now().plusSeconds(3600), true));
        assertEquals(422, tooLong.getStatusCode().value());
    }

    @Test
    void concurrentNicknameChangesCannotBypassCooldown() throws Exception {
        long userId = createUser("13800139018");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> {
                ready.countDown(); start.await();
                return send(HttpMethod.PATCH, "/auth/profile/nickname", Map.of("nickname", "First"), accessToken);
            });
            var second = executor.submit(() -> {
                ready.countDown(); start.await();
                return send(HttpMethod.PATCH, "/auth/profile/nickname", Map.of("nickname", "Second"), accessToken);
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            var statuses = List.of(first.get(15, TimeUnit.SECONDS).getStatusCode().value(), second.get(15, TimeUnit.SECONDS).getStatusCode().value());
            assertTrue(statuses.contains(200), statuses.toString());
            assertTrue(statuses.contains(429), statuses.toString());
        }
    }

    @Test
    void realNameRejectsBlankNameBeforeContactingProvider() {
        long userId = createUser("13800139019");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        var response = send(HttpMethod.POST, "/auth/realname",
                Map.of("real_name", "   ", "id_number", "11010519491231002X", "meta_info", Map.of("device", "test")), accessToken);
        assertEquals(422, response.getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM real_name_verifications WHERE user_id=?", Integer.class, userId));
    }

    @Test
    void removedVersionEndpointReturnsNotFoundWithoutTriggeringAuthentication() {
        assertEquals(404,send(HttpMethod.GET,"/app/version?platform=android",null,null).getStatusCode().value());
    }

    @Test
    void missingTimezoneAndInvalidLocationKeep422DetailShape() throws Exception {
        long userId = createUser("13800139007");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> noTimezone = send(HttpMethod.POST, "/todos", Map.of(
                "title", "bad date", "due_at", "2026-12-08T09:30:00"), accessToken);
        assertEquals(422, noTimezone.getStatusCode().value());
        assertTrue(json(noTimezone).path("detail").isArray());
        assertEquals("body", json(noTimezone).path("detail").get(0).path("loc").get(0).asText());
        ResponseEntity<String> placeOnly = send(HttpMethod.POST, "/todos", Map.of(
                "title", "place only", "place_name", "office"), accessToken);
        assertEquals(200, placeOnly.getStatusCode().value(), placeOnly.getBody());
        ResponseEntity<String> coordsWithoutName = send(HttpMethod.POST, "/todos", Map.of(
                "title", "coords only", "latitude", 30.0, "longitude", 120.0), accessToken);
        assertEquals(422, coordsWithoutName.getStatusCode().value());
        assertTrue(json(coordsWithoutName).path("detail").isArray());
    }

    @Test
    void eventAndTodoListsAreBoundedAndOrderedWithStablePagination() throws Exception {
        long userId = createUser("13800139101");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        for (int i = 1; i <= 3; i++) {
            ResponseEntity<String> created = send(HttpMethod.POST, "/events", Map.of(
                    "title", "event-" + i, "start_at", "2026-03-0" + i + "T10:00:00+08:00",
                    "place_name", "office", "latitude", 30.0, "longitude", 120.0), accessToken);
            assertEquals(200, created.getStatusCode().value(), created.getBody());
        }
        ResponseEntity<String> firstPage = get("/events?limit=2&offset=0", accessToken);
        assertEquals(2, json(firstPage).size());
        assertEquals("3", firstPage.getHeaders().getFirst("X-Total-Count"));
        assertEquals("true", firstPage.getHeaders().getFirst("X-Has-More"));
        assertEquals("event-1", json(firstPage).get(0).path("title").asText());
        assertEquals("event-2", json(firstPage).get(1).path("title").asText());
        ResponseEntity<String> lastPage = get("/events?limit=2&offset=2", accessToken);
        assertEquals(1, json(lastPage).size());
        assertEquals("false", lastPage.getHeaders().getFirst("X-Has-More"));
        assertEquals(3, json(get("/events", accessToken)).size());
        assertEquals(422, get("/events?limit=0", accessToken).getStatusCode().value());
        assertEquals(422, get("/events?offset=-1", accessToken).getStatusCode().value());

        for (int i = 1; i <= 3; i++) {
            assertEquals(200, send(HttpMethod.POST, "/todos",
                    Map.of("title", "todo-" + i, "completed", false), accessToken).getStatusCode().value());
        }
        ResponseEntity<String> todos = get("/todos?limit=1", accessToken);
        assertEquals(1, json(todos).size());
        assertEquals("3", todos.getHeaders().getFirst("X-Total-Count"));
        assertEquals("true", todos.getHeaders().getFirst("X-Has-More"));
    }

    @Test
    void longStoredNotesRemainReadableButNewNotesAreBounded() throws Exception {
        long userId = createUser("13800139102");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        String longNotes = "x".repeat(6000);
        insertTestEvent(userId, "legacy", longNotes, null, "[]");
        ResponseEntity<String> read = get("/events", accessToken);
        assertEquals(200, read.getStatusCode().value(), read.getBody());
        assertEquals(6000, json(read).get(0).path("notes").asText().length());

        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "new"); body.put("start_at", "2026-05-01T10:00:00+08:00");
        body.put("place_name", "office"); body.put("latitude", 30.0); body.put("longitude", 120.0);
        body.put("notes", "y".repeat(4001));
        ResponseEntity<String> tooLong = send(HttpMethod.POST, "/events", body, accessToken);
        assertEquals(422, tooLong.getStatusCode().value(), tooLong.getBody());
        assertEquals("body", json(tooLong).path("detail").get(0).path("loc").get(0).asText());
        assertEquals("notes", json(tooLong).path("detail").get(0).path("loc").get(1).asText());
        body.put("notes", "y".repeat(4000));
        assertEquals(200, send(HttpMethod.POST, "/events", body, accessToken).getStatusCode().value());
    }

    @Test
    void accountDeletionDefersStagingAvatarCleanupUntilUploadAuthorizationExpires() throws Exception {
        long userId = createUser("13800139103");
        jdbc.update("UPDATE users SET avatar_key='avatars/users/3/current.jpg' WHERE id=?", userId);
        jdbc.update("INSERT INTO avatar_upload_intents(id,user_id,object_key,expected_size,expires_at) VALUES ('defer-1',?,'avatars/staging/3/pending.upload',10,now()+interval '5 minutes')", userId);
        OffsetDateTime intentExpiry = jdbc.queryForObject(
                "SELECT expires_at FROM avatar_upload_intents WHERE id='defer-1'", OffsetDateTime.class);
        HttpHeaders headers = bearer(token(userId, null, Instant.now().plusSeconds(3600), true));
        ResponseEntity<String> response = http.exchange(uri("/auth/account"), HttpMethod.DELETE,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM avatar_object_cleanups", Integer.class));
        OffsetDateTime staging = jdbc.queryForObject("SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key=?",
                OffsetDateTime.class, "avatars/staging/3/pending.upload");
        assertTrue(staging.isAfter(intentExpiry), staging + " must be after " + intentExpiry);
        OffsetDateTime current = jdbc.queryForObject("SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key=?",
                OffsetDateTime.class, "avatars/users/3/current.jpg");
        assertTrue(current.isBefore(OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(10)));
    }

    @Test
    void avatarCleanupClaimsOnlyDueTasksAndLeasesThem() {
        jdbc.update("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) VALUES ('due',0,now()-interval '1 minute',now()),('future',0,now()+interval '1 hour',now())");
        OffsetDateTime futureBefore = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='future'", OffsetDateTime.class);
        var claimed = avatarCleanups.claimDue(300, 100);
        assertTrue(claimed.stream().anyMatch(task -> "due".equals(task.key())));
        assertFalse(claimed.stream().anyMatch(task -> "future".equals(task.key())));
        OffsetDateTime dueAfter = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='due'", OffsetDateTime.class);
        assertTrue(dueAfter.isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(200)));
        OffsetDateTime futureAfter = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='future'", OffsetDateTime.class);
        assertEquals(futureBefore.toInstant(), futureAfter.toInstant());
    }

    @Test
    void phoneChangeRevokesExistingSessionsAndDisableReenableCannotRestoreThem() throws Exception {
        long userId = createUser("13800139104");
        String oldPhone = "13800139104", newPhone = "13800139105";
        String oldToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        assertEquals(200, get("/todos", oldToken).getStatusCode().value());

        String currentKey = hmac("phone-change-current:" + userId + ":" + oldPhone);
        String newKey = hmac("phone-change-new:" + userId + ":" + newPhone);
        OffsetDateTime challengeExpiry = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(300);
        jdbc.update("INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES (?,?,?,0),(?,?,?,0)",
                currentKey, hmac(currentKey + ":111111"), challengeExpiry,
                newKey, hmac(newKey + ":222222"), challengeExpiry);
        ResponseEntity<String> changed = send(HttpMethod.POST, "/auth/phone-change/verify",
                Map.of("phone", newPhone, "current_code", "111111", "new_code", "222222"), oldToken);
        assertEquals(200, changed.getStatusCode().value(), changed.getBody());
        String encryptedPhone = jdbc.queryForObject("SELECT phone FROM users WHERE id=?", String.class, userId);
        assertNotEquals(newPhone, encryptedPhone);
        assertEquals(newPhone, contacts.decryptPhone(userId, encryptedPhone));
        assertEquals(401, get("/todos", oldToken).getStatusCode().value());

        String beforeDisable = versionedToken(userId, userTokenVersions.currentVersion(userId));
        assertEquals(200, get("/todos", beforeDisable).getStatusCode().value());
        userTokenVersions.invalidateAll(userId);
        jdbc.update("UPDATE users SET disabled=true WHERE id=?", userId);
        ResponseEntity<String> disabled = get("/todos", beforeDisable);
        assertEquals(403, disabled.getStatusCode().value());
        assertEquals("account_disabled", json(disabled).path("code").asText());
        jdbc.update("UPDATE users SET disabled=false WHERE id=?", userId);
        assertEquals(401, get("/todos", beforeDisable).getStatusCode().value(),
                "re-enabling must not resurrect a token issued before the disable");
        String fresh = versionedToken(userId, userTokenVersions.currentVersion(userId));
        assertEquals(200, get("/todos", fresh).getStatusCode().value());

        ResponseEntity<String> missing = send(HttpMethod.GET, "/todos", null, null);
        assertEquals(401, missing.getStatusCode().value());
        assertEquals("unauthenticated", json(missing).path("code").asText());
    }

    @Test
    void skipDatesAreValidatedBoundedAndReconciledOnRuleChange() throws Exception {
        long userId = createUser("13800139106");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "weekly"); body.put("start_at", "2026-12-08T09:30:00+08:00");
        body.put("place_name", "office"); body.put("latitude", 30.0); body.put("longitude", 120.0);
        body.put("recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 4));
        ResponseEntity<String> created = send(HttpMethod.POST, "/events", body, accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        long eventId = json(created).path("id").asLong();

        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-16"), accessToken).getStatusCode().value());
        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2027-02-01"), accessToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-15"), accessToken).getStatusCode().value());

        body.put("recurrence", Map.of("interval", 1, "unit", "month", "end_type", "date", "end_value", "2026-12-31"));
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId, body, accessToken).getStatusCode().value());
        assertEquals("[]", json(get("/events", accessToken)).get(0).path("skipped_dates").toString(),
                "skip dates that are not occurrences of the new rule must be dropped");

        body.put("recurrence", Map.of("interval", 1, "unit", "day", "end_type", "date", "end_value", "2029-12-31"));
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId, body, accessToken).getStatusCode().value());
        jdbc.update("UPDATE events SET skipped_dates=CAST(? AS jsonb) WHERE id=?", "[\"2026-12-15\",\"bogus\"]", eventId);
        assertEquals(200, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-20"), accessToken).getStatusCode().value());
        JsonNode normalized = json(get("/events", accessToken)).get(0).path("skipped_dates");
        assertEquals("[\"2026-12-15\",\"2026-12-20\"]", normalized.toString());

        java.util.List<String> many = new java.util.ArrayList<>();
        LocalDate date = LocalDate.parse("2026-01-01");
        for (int i = 0; i < 500; i++) many.add(date.plusDays(i).toString());
        jdbc.update("UPDATE events SET skipped_dates=CAST(? AS jsonb) WHERE id=?", objectMapper.writeValueAsString(many), eventId);
        ResponseEntity<String> capped = send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2028-06-01"), accessToken);
        assertEquals(422, capped.getStatusCode().value());
        assertTrue(json(capped).path("detail").asText().contains("上限") || json(capped).path("detail").get(0).path("msg").asText().contains("上限"));
    }

    @Test
    void otpSendStateAllowsRetryAfterProviderFailureWithoutBypassingCooldown() {
        String ip = "198.51.100.77", subject = "13800139107";
        var first = verificationChallenges.reserve("sms", subject, ip, "123456");
        assertEquals(ApiException.Kind.TOO_MANY_REQUESTS, assertThrows(ApiException.class,
                () -> verificationChallenges.reserve("sms", subject, ip, "654321")).kind());
        verificationChallenges.failSend(first);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM verification_sends WHERE ip_key=?",
                Integer.class, verificationChallenges.digest(ip)));
        var retry = verificationChallenges.reserve("sms", subject, ip, "654321");
        assertNotNull(retry);
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM verification_sends WHERE ip_key=?",
                Integer.class, verificationChallenges.digest(ip)),
                "the failed attempt must keep counting toward the per-IP abuse budget");
        assertEquals(ApiException.Kind.TOO_MANY_REQUESTS, assertThrows(ApiException.class,
                () -> verificationChallenges.reserve("sms", subject, ip, "111111")).kind(),
                "a successful retry must keep the 60s cooldown");
    }

    @Test
    void concurrentOtpRequestsCannotBothReserveASend() throws Exception {
        String ip = "198.51.100.78", subject = "13800139108";
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var tasks = List.of(
                    executor.submit(() -> reserveStatus(ready, start, subject, ip)),
                    executor.submit(() -> reserveStatus(ready, start, subject, ip)));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            var statuses = List.of(tasks.get(0).get(15, TimeUnit.SECONDS), tasks.get(1).get(15, TimeUnit.SECONDS));
            assertTrue(statuses.contains(200), statuses.toString());
            assertTrue(statuses.contains(429), statuses.toString());
        }
    }

    @Test
    void consentUpdatesOnlyForwardAndKeepsServerRecordOnStaleRetry() throws Exception {
        long userId = createUser("13800139109");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime accepted = OffsetDateTime.now(ZoneOffset.UTC);
        ResponseEntity<String> first = send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        assertEquals(true, json(first).path("updated").asBoolean());
        assertEquals("2.2", jdbc.queryForObject("SELECT legal_policy_version FROM users WHERE id=?", String.class, userId));

        ResponseEntity<String> stale = send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "1.0", "age_confirmed", true,
                "accepted_at", accepted.minusDays(30).toString()), accessToken);
        assertEquals(200, stale.getStatusCode().value(), stale.getBody());
        assertEquals(false, json(stale).path("updated").asBoolean());
        assertEquals("2.2", jdbc.queryForObject("SELECT legal_policy_version FROM users WHERE id=?", String.class, userId));

        assertEquals(422, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "x".repeat(33), "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken).getStatusCode().value());
        assertEquals(422, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", false,
                "accepted_at", accepted.toString()), accessToken).getStatusCode().value());
        assertEquals(401, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), null).getStatusCode().value());
    }

    @Test
    void historicalBadRecurrenceRowsRemainReadable() throws Exception {
        long userId = createUser("13800139110");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        insertTestEvent(userId, "legacy", null, "{\"interval\":1,\"unit\":\"day\",\"end_type\":\"date\",\"end_value\":\"2026-01-01\"}", "[\"2026-01-01\",\"bogus\"]");
        ResponseEntity<String> response = get("/events", accessToken);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals("legacy", json(response).get(0).path("title").asText());
    }

    @Test
    void adminDisableReenableInvalidatesOldTokensButNotFreshlyIssuedOnes() throws Exception {
        String username = "admin-ver-" + System.nanoTime();
        long adminId = jdbc.queryForObject(
                "INSERT INTO admin_accounts(username,password_hash,role,disabled) VALUES (?,?, 'super_admin', false) RETURNING id",
                Long.class, username, com.chronocloud.chronoflow.common.security.PasswordHash.encode("admin-pass-123"));
        ResponseEntity<String> login = post("/admin/login", Map.of("username", username, "password", "admin-pass-123"));
        assertEquals(200, login.getStatusCode().value(), login.getBody());
        String oldToken = json(login).path("access_token").asText();
        Jwt oldJwt = jwtDecoder.decode(oldToken);
        assertEquals(0L, ((Number) oldJwt.getClaim("ver")).longValue());
        assertEquals(200, get("/admin/me", oldToken).getStatusCode().value());

        adminTokenVersions.invalidateAll(adminId);
        jdbc.update("UPDATE admin_accounts SET disabled=true WHERE id=?", adminId);
        ResponseEntity<String> disabled = get("/admin/me", oldToken);
        assertEquals(403, disabled.getStatusCode().value(), disabled.getBody());
        assertEquals("account_disabled", json(disabled).path("code").asText());
        jdbc.update("UPDATE admin_accounts SET disabled=false WHERE id=?", adminId);
        ResponseEntity<String> stale = get("/admin/me", oldToken);
        assertEquals(401, stale.getStatusCode().value(), stale.getBody());
        assertEquals("unauthenticated", json(stale).path("code").asText());

        ResponseEntity<String> relogin = post("/admin/login", Map.of("username", username, "password", "admin-pass-123"));
        assertEquals(200, relogin.getStatusCode().value(), relogin.getBody());
        String freshToken = json(relogin).path("access_token").asText();
        assertEquals(1L, ((Number) jwtDecoder.decode(freshToken).getClaim("ver")).longValue());
        assertEquals(200, get("/admin/me", freshToken).getStatusCode().value());

        // Version rows live in their own tables and are not touched by the token expiry sweep.
        jdbc.update("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES ('expired-token-hash', now()-interval '1 day')");
        jdbc.update("INSERT INTO user_token_versions(user_id,version) VALUES (?, 3) ON CONFLICT (user_id) DO UPDATE SET version=3",
                createUser("13800139888"));
        authMapper.deleteExpiredTokens();
        assertEquals(0, jdbc.queryForObject(
                "SELECT count(*) FROM revoked_user_tokens WHERE token_hash='expired-token-hash'", Integer.class));
        assertEquals(1, jdbc.queryForObject(
                "SELECT count(*) FROM user_token_versions WHERE user_id=(SELECT id FROM users WHERE phone_index IS NOT NULL) AND version=3",
                Integer.class));
    }

    private int reserveStatus(CountDownLatch ready, CountDownLatch start, String subject, String ip) throws Exception {
        ready.countDown();
        assertTrue(start.await(5, TimeUnit.SECONDS));
        try {
            verificationChallenges.reserve("sms", subject, ip, "123456");
            return 200;
        } catch (ApiException exception) {
            return new com.chronocloud.chronoflow.web.ApiErrorHandler().api(exception).getStatusCode().value();
        }
    }

    private String versionedToken(long userId, long version) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().id("ver-" + userId + "-" + System.nanoTime())
                .subject(Long.toString(userId)).claim("type", "user").claim("ver", version)
                .issuedAt(now).expiresAt(now.plusSeconds(3600));
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build())).getTokenValue();
    }

    private ResponseEntity<String> concurrentPatch(CountDownLatch ready, CountDownLatch start, long id,
                                                    Map<String, Object> body, String accessToken) throws Exception {
        ready.countDown();
        assertTrue(start.await(5, TimeUnit.SECONDS));
        return send(HttpMethod.PATCH, "/todos/" + id, body, accessToken);
    }

    private ResponseEntity<String> rawPatchNull(String path, String field, String accessToken) {
        HttpHeaders headers = bearer(accessToken);
        headers.setContentType(MediaType.APPLICATION_JSON);
        String json = "{\"" + field + "\":null}";
        return http.exchange(uri(path), HttpMethod.PATCH, new HttpEntity<>(json, headers), String.class);
    }

    private ResponseEntity<String> get(String path, String accessToken) {
        return http.exchange(uri(path), HttpMethod.GET, new HttpEntity<>(bearer(accessToken)), String.class);
    }

    private ResponseEntity<String> post(String path, Object body) {
        return send(HttpMethod.POST, path, body, null);
    }

    private ResponseEntity<String> postAs(String path,Object body,String accessToken) {
        return send(HttpMethod.POST,path,body,accessToken);
    }

    private ResponseEntity<String> send(HttpMethod method, String path, Object body, String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (accessToken != null) headers.setBearerAuth(accessToken);
        return http.exchange(uri(path), method, new HttpEntity<>(body, headers), String.class);
    }

    private HttpHeaders bearer(String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        return headers;
    }

    private String uri(String path) { return "http://localhost:" + port + path; }

    private JsonNode json(ResponseEntity<String> response) throws Exception {
        return objectMapper.readTree(response.getBody());
    }

    private Map<String, Object> verifyBody(String phone, String code) {
        return Map.of("phone", phone, "code", code, "age_confirmed", true, "legal_policy_version", "1.0");
    }


    @Test
    void disablingUsersThroughEitherAdminApiRevokesExistingTokens() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        long platformDisabled=createUser("13800139106"),legacyDisabled=createUser("13800139107");
        String platformToken=versionedToken(platformDisabled,userTokenVersions.currentVersion(platformDisabled));
        String legacyToken=versionedToken(legacyDisabled,userTokenVersions.currentVersion(legacyDisabled));
        assertEquals(200,get("/todos",platformToken).getStatusCode().value());
        assertEquals(200,get("/todos",legacyToken).getStatusCode().value());

        assertEquals(200,send(HttpMethod.PATCH,"/platform/accounts/"+platformDisabled+"/status",
                Map.of("disabled",true,"reason","违规使用"),platform).getStatusCode().value());
        assertEquals(403,get("/todos",platformToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/accounts/"+platformDisabled+"/status",
                Map.of("disabled",false,"reason","恢复账号"),platform).getStatusCode().value());
        assertEquals(401,get("/todos",platformToken).getStatusCode().value(),
                "重新启用不得恢复停用前的令牌");

        assertEquals(200,send(HttpMethod.PATCH,"/admin/users/"+legacyDisabled+"/status",
                Map.of("disabled",true,"reason","违规使用"),platform).getStatusCode().value());
        assertEquals(403,get("/todos",legacyToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/admin/users/"+legacyDisabled+"/status",
                Map.of("disabled",false,"reason","恢复账号"),platform).getStatusCode().value());
        assertEquals(401,get("/todos",legacyToken).getStatusCode().value());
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

    private long insertTestTodo(long userId, String title) {
        long id = jdbc.queryForObject("SELECT nextval('todos_id_seq')", Long.class);
        String payload = sensitiveRecords.encryptTodo(userId, Long.toString(id), new com.chronocloud.chronoflow.common.security.SensitiveRecordCodec.TodoValues(title, null, null, null));
        jdbc.update("INSERT INTO todos(id,user_id,title,completed,created_at,protected_payload) VALUES (?,?,'',false,now(),?)", id,userId,payload);
        return id;
    }

    private long insertTestEvent(long userId, String title, String notes, String recurrence, String skipped) {
        long id = jdbc.queryForObject("SELECT nextval('events_id_seq')", Long.class);
        String payload = sensitiveRecords.encryptEvent(userId, Long.toString(id), new com.chronocloud.chronoflow.common.security.SensitiveRecordCodec.EventValues(title, notes, null, null, null, null));
        jdbc.update("INSERT INTO events(id,user_id,title,start_at,recurrence,skipped_dates,created_at,updated_at,protected_payload) VALUES (?,?,'',now(),CAST(? AS jsonb),CAST(? AS jsonb),now(),now(),?)", id,userId,recurrence,skipped,payload);
        return id;
    }

    private long createAdmin(String role, Long unused) {
        return jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,disabled) VALUES (?,?,?,false) RETURNING id",
                Long.class, "test-" + System.nanoTime(), "unused", role);
    }

    private String token(long userId, String type, Instant expiresAt, boolean includeSubject) {
        Instant issuedAt = Instant.now();
        if (expiresAt != null && !expiresAt.isAfter(issuedAt)) issuedAt = expiresAt.minusSeconds(60);
        var claims = JwtClaimsSet.builder().id("test-" + userId + "-" + System.nanoTime())
                .issuedAt(issuedAt);
        if (includeSubject) claims.subject(Long.toString(userId));
        if (expiresAt != null) claims.expiresAt(expiresAt);
        if (type != null) claims.claim("type", type);
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build())).getTokenValue();
    }
}
