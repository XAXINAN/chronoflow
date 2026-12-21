package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Administrator token invalidation symmetric to {@link UserTokenVersions}. */
@Service
public class AdminTokenVersions {
    private final AuthenticationMapper mapper;
    private final TransactionTemplate transactions;

    public AdminTokenVersions(AuthenticationMapper mapper, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.transactions = new TransactionTemplate(manager);
    }

    public long currentVersion(long adminId) {
        return mapper.adminTokenVersion(adminId);
    }

    public long invalidateAll(long adminId) {
        Long version = transactions.execute(status -> {
            mapper.advisoryLock(-adminId);
            long next = mapper.adminTokenVersion(adminId) + 1;
            mapper.addAdminTokenVersion(adminId, next);
            return next;
        });
        return version == null ? 0L : version;
    }
}
