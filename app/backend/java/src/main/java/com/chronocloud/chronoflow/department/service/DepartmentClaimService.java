package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.DepartmentClaimMapper;
import java.nio.ByteBuffer;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentClaimService {
    private static final int USER_ATTEMPT_LIMIT = 20;
    private static final int IP_ATTEMPT_LIMIT = 60;
    private static final String FAILURE_MESSAGE = "申领失败，请检查凭证或联系管理员";
    private static final String LIMITED_MESSAGE = "尝试次数过多，请稍后重试";
    private final DepartmentClaimMapper mapper;
    private final com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators;
    private final VerificationChallengeService challenges;
    private final TransactionTemplate transactions;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    public DepartmentClaimService(DepartmentClaimMapper mapper, com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators, VerificationChallengeService challenges, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.tenantAdministrators = tenantAdministrators;
        this.challenges = challenges;
        this.transactions = new TransactionTemplate(manager);
    }

    public java.util.List<DepartmentClaimMapper.Identity> identities(long user) { return mapper.identities(user); }

    public void claim(long user, String organization, long department, String number, String password) {
        claim(user, organization, department, number, password, "unknown");
    }

    /**
     * 申领部门账号。
     *
     * <p>除账号自身的失败次数外，还按调用者与来源地址统计所有申领尝试（包括不存在的
     * 组织、人员或账号），使跨目标探测同样受限。计数在 PostgreSQL 事务级咨询锁内完成，
     * 并发请求不能绕过限制；错误信息与账号锁定保持一致。
     */
    public void claim(long user, String organization, long department, String number, String password, String ip) {
        // Return the result instead of throwing inside the transaction: failure counts must commit.
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, FAILURE_MESSAGE);
        String organizationCode = organization.strip().toUpperCase(java.util.Locale.ROOT);
        String subjectKey = challenges.digest("claim-user:" + user);
        String ipKey = challenges.digest("claim-ip:" + (ip == null ? "unknown" : ip));
        HttpStatus result = transactions.execute(status -> {
            List.of("ip:" + ipKey, "subject:" + subjectKey).stream().sorted().forEach(this::lock);
            mapper.deleteOldAttempts(user);
            if (mapper.userAttempts(user) >= USER_ATTEMPT_LIMIT || mapper.ipAttempts(ipKey) >= IP_ATTEMPT_LIMIT) return HttpStatus.TOO_MANY_REQUESTS;
            mapper.recordAttempt(user, ipKey);
            if (mapper.lockTenant(organizationCode) == null) return HttpStatus.UNAUTHORIZED;
            var person = mapper.lockPerson(organizationCode, number.strip());
            if (person == null) return HttpStatus.UNAUTHORIZED;
            var account = mapper.lockAccount(person.id(), department);
            if (account == null || !"pending".equals(account.status()) || account.passwordHash() == null) return HttpStatus.UNAUTHORIZED;
            OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
            if (account.lockedUntil() != null && account.lockedUntil().isAfter(now)) return HttpStatus.TOO_MANY_REQUESTS;
            if (account.passwordExpiresAt() == null || !account.passwordExpiresAt().isAfter(now)) return HttpStatus.UNAUTHORIZED;
            if (!passwords.matches(password, account.passwordHash())) {
                int failures = account.lockedUntil() != null && !account.lockedUntil().isAfter(now) ? 1 : account.failedAttempts() + 1;
                mapper.failed(account.id(), failures >= 5 ? 0 : failures, failures >= 5 ? now.plusMinutes(15) : null);
                mapper.auditClaim(user, account.tenantId(), account.departmentId(), account.id(), "failure");
                return failures >= 5 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.UNAUTHORIZED;
            }
            if ((person.userId() != null && person.userId() != user) || mapper.conflictingBindings(person.id(), user) > 0 || tenantAdministrators.conflictingBindings(person.id(), user) > 0) return HttpStatus.CONFLICT;
            mapper.claim(account.id(), user);
            mapper.auditClaim(user, account.tenantId(), account.departmentId(), account.id(), "success");
            return HttpStatus.OK;
        });
        if (result != HttpStatus.OK) throw new ResponseStatusException(result, result == HttpStatus.TOO_MANY_REQUESTS ? LIMITED_MESSAGE : FAILURE_MESSAGE);
    }

    private void lock(String value) {
        try {
            mapper.advisoryLock(ByteBuffer.wrap(java.security.MessageDigest.getInstance("SHA-256").digest(value.getBytes(java.nio.charset.StandardCharsets.UTF_8))).getLong());
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException("claim rate limit lock failed", exception);
        }
    }
}
