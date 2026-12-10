package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Account-level token invalidation.
 *
 * <p>Tokens are stamped with the account token version at issue time
 * ({@code ver} claim). {@link #invalidateAll(long)} appends the next version to
 * the shared {@code revoked_user_tokens} ledger; every token carrying an older
 * version is rejected by {@code UserAuthFilter}. This makes disabling an
 * account, changing its phone number or resetting its password revoke sessions
 * that would otherwise become usable again after a re-enable.</p>
 *
 * <p>Other services (platform account disable, department password change) must
 * call {@link #invalidateAll(long)} in the same transaction as the credential
 * or status change.</p>
 */
@Service
public class UserTokenVersions {
    private final AuthenticationMapper mapper;
    private final TransactionTemplate transactions;
    @Value("${USER_TOKEN_TTL_DAYS:30}") private long tokenTtlDays;

    public UserTokenVersions(AuthenticationMapper mapper, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(manager);
    }

    public long currentVersion(long userId) {
        return mapper.userTokenVersion(userId);
    }

    /**
     * Invalidates all tokens issued before this call for the account and
     * returns the new version. Idempotent under concurrent callers because the
     * per-user advisory lock serializes version allocation.
     */
    public long invalidateAll(long userId) {
        Long version = transactions.execute(status -> {
            mapper.advisoryLock(userId);
            long next = mapper.userTokenVersion(userId) + 1;
            mapper.addTokenVersion(userId, next,
                    OffsetDateTime.now(ZoneOffset.UTC).plusDays(Math.max(1, tokenTtlDays) + 1));
            return next;
        });
        return version == null ? 0L : version;
    }
}
