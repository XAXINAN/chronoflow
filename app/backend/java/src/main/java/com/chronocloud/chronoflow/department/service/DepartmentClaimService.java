package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.DepartmentClaimMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentClaimService {
    private final DepartmentClaimMapper mapper;
    private final TransactionTemplate transactions;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    public DepartmentClaimService(DepartmentClaimMapper mapper, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(manager);
    }

    public java.util.List<DepartmentClaimMapper.Identity> identities(long user) { return mapper.identities(user); }

    public void claim(long user, String organization, long department, String number, String password) {
        // Return the result instead of throwing inside the transaction: failure counts must commit.
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "申领失败，请检查凭证或联系管理员");
        String organizationCode = organization.strip().toUpperCase(java.util.Locale.ROOT);
        HttpStatus result = transactions.execute(status -> {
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
            if ((person.userId() != null && person.userId() != user) || mapper.conflictingBindings(person.id(), user) > 0) return HttpStatus.CONFLICT;
            mapper.claim(account.id(), user);
            mapper.auditClaim(user, account.tenantId(), account.departmentId(), account.id(), "success");
            return HttpStatus.OK;
        });
        if (result != HttpStatus.OK) throw new ResponseStatusException(result, result == HttpStatus.TOO_MANY_REQUESTS ? "尝试次数过多，请稍后重试" : "申领失败，请检查凭证或联系管理员");
    }
}
