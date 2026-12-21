package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Account-level token invalidation backed by {@code user_token_versions}.
 * Tokens carry the account version at issue time; invalidateAll bumps it under
 * a per-user advisory lock so concurrent callers cannot reuse a stale value.
 */
@Service
public class UserTokenVersions {
    private final AuthenticationMapper mapper;
    private final TransactionTemplate transactions;

    public UserTokenVersions(AuthenticationMapper mapper, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(manager);
    }

    public long currentVersion(long userId) {
        return mapper.userTokenVersion(userId);
    }

    public long invalidateAll(long userId) {
        Long version = transactions.execute(status -> {
            mapper.advisoryLock(userId);
            long next = mapper.userTokenVersion(userId) + 1;
            mapper.addTokenVersion(userId, next);
            return next;
        });
        return version == null ? 0L : version;
    }
}
