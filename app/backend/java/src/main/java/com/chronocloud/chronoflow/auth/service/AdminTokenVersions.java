package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Account-level token invalidation for administrator accounts, symmetric to
 * {@link UserTokenVersions}.
 *
 * <p>Admin JWTs carry a {@code ver} claim (legacy tokens are version 0). The
 * version ledger lives in the shared {@code revoked_user_tokens} table under
 * the {@code av:<adminId>:<version>} prefix, which cannot collide with user
 * token hashes or {@code uv:...} markers. Disabling an administrator, or any
 * other credential/status change that must end existing sessions, must call
 * {@link #invalidateAll(long)} in the same transaction.</p>
 */
@Service
public class AdminTokenVersions {
    private final AuthenticationMapper mapper;
    private final TransactionTemplate transactions;
    @Value("${ADMIN_TOKEN_TTL_HOURS:8}") private long tokenTtlHours;

    public AdminTokenVersions(AuthenticationMapper mapper, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(manager);
    }

    public long currentVersion(long adminId) {
        return mapper.adminTokenVersion(adminId);
    }

    /**
     * Invalidates every administrator bound to the tenant. Call this when a
     * tenant is disabled so its administrators' tokens cannot become usable
     * again after the tenant is re-enabled.
     */
    public int invalidateAllForTenant(long tenantId) {
        var adminIds = mapper.adminIdsForTenant(tenantId);
        for (long adminId : adminIds) invalidateAll(adminId);
        return adminIds.size();
    }

    /**
     * Invalidates all administrator tokens issued before this call and returns
     * the new version. The negative advisory-lock key keeps admin version
     * allocation independent from user version allocation (ids are positive).
     */
    public long invalidateAll(long adminId) {
        Long version = transactions.execute(status -> {
            mapper.advisoryLock(-adminId);
            long next = mapper.adminTokenVersion(adminId) + 1;
            mapper.addAdminTokenVersion(adminId, next,
                    OffsetDateTime.now(ZoneOffset.UTC).plusHours(Math.max(1, tokenTtlHours)).plusDays(1));
            return next;
        });
        return version == null ? 0L : version;
    }
}
