package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushDeviceEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushPreferenceEntity;
import jakarta.annotation.PreDestroy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 群组站内通知落库后的异步系统推送。
 *
 * <p>推送只注册事务提交后回调，HTTP 请求交给独立单线程执行；任何设备或供应商失败只会
 * 记录日志/清理失效令牌，不会反向影响群组业务或站内通知。
 */
@Service
public class GroupPushService {
    private static final Logger log = LoggerFactory.getLogger(GroupPushService.class);
    private static final int MAX_QUEUED_TASKS = 256;

    public record NotificationPush(
            long notificationId,
            Long groupId,
            long userId,
            String kind,
            String referenceType,
            String referenceId) {}

    private final GroupMapper mapper;
    private final GroupPushTransport transport;
    private final boolean enabled;
    private final Executor executor;
    private final ExecutorService ownedExecutor;

    @Autowired
    public GroupPushService(
            GroupMapper mapper,
            GroupPushTransport transport,
            @Value("${chronoflow.group-push.enabled:true}") boolean enabled) {
        this(mapper, transport, enabled, createExecutor());
    }

    GroupPushService(GroupMapper mapper, GroupPushTransport transport, boolean enabled, Executor executor) {
        this.mapper = mapper;
        this.transport = transport;
        this.enabled = enabled;
        this.executor = executor;
        this.ownedExecutor = executor instanceof ExecutorService service ? service : null;
    }

    /** 必须在调用方事务内登记；事务提交后才真正入队，回滚时不会发送。 */
    public void scheduleAfterCommit(Collection<NotificationPush> requests) {
        if (!enabled || requests == null || requests.isEmpty()) return;
        List<NotificationPush> snapshot = requests.stream().filter(Objects::nonNull).toList();
        if (snapshot.isEmpty()) return;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    enqueue(snapshot);
                }
            });
        } else {
            enqueue(snapshot);
        }
    }

    private void enqueue(List<NotificationPush> requests) {
        try {
            executor.execute(() -> deliver(requests));
        } catch (RuntimeException rejected) {
            log.warn("群组系统推送队列已满，本次推送跳过");
        }
    }

    /** 包内可见用于单元测试；实际运行由单线程执行器按批串行调用。 */
    void deliver(Collection<NotificationPush> requests) {
        if (!enabled || requests == null || requests.isEmpty()) return;
        try {
            List<GroupPushTransport.Message> messages = new ArrayList<>();
            for (NotificationPush request : requests) {
                if (request == null || request.userId <= 0) continue;
                if (request.groupId != null) {
                    PushPreferenceEntity preference = mapper.findPushPreference(request.groupId, request.userId);
                    if (preference != null && Boolean.FALSE.equals(preference.pushEnabled)) continue;
                }
                List<PushDeviceEntity> devices = mapper.listPushDevices(request.userId);
                if (devices == null || devices.isEmpty()) continue;
                Map<String, Object> data = pushData(request);
                for (PushDeviceEntity device : devices) {
                    if (device == null || device.deviceToken == null || device.deviceToken.isBlank()) continue;
                    messages.add(new GroupPushTransport.Message(device.deviceToken, data));
                }
            }
            if (messages.isEmpty()) return;
            List<String> invalidTokens = transport.send(messages);
            if (invalidTokens == null || invalidTokens.isEmpty()) return;
            for (String token : new LinkedHashSet<>(invalidTokens)) {
                if (token == null || token.isBlank()) continue;
                try {
                    mapper.deletePushDeviceByTokenHash(GroupPushDeviceService.tokenHash(token));
                } catch (RuntimeException failure) {
                    log.warn("清理失效推送令牌失败: {}", failure.getClass().getSimpleName());
                }
            }
        } catch (RuntimeException failure) {
            log.warn("群组系统推送处理失败: {}", failure.getClass().getSimpleName());
        }
    }

    @PreDestroy
    void shutdown() {
        if (ownedExecutor != null) ownedExecutor.shutdownNow();
    }

    private static Map<String, Object> pushData(NotificationPush request) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("source", "group");
        if (request.groupId != null) data.put("groupId", request.groupId);
        if (request.notificationId > 0) data.put("notificationId", request.notificationId);
        if (request.kind != null) data.put("kind", request.kind);
        if (request.referenceType != null) data.put("referenceType", request.referenceType);
        if (request.referenceId != null) data.put("referenceId", request.referenceId);
        return data;
    }

    private static ExecutorService createExecutor() {
        ThreadPoolExecutor executor = new ThreadPoolExecutor(
                1,
                1,
                0L,
                TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(MAX_QUEUED_TASKS),
                runnable -> {
                    Thread thread = new Thread(runnable, "group-push-sender");
                    thread.setDaemon(true);
                    return thread;
                },
                (runnable, pool) -> {
                    throw new java.util.concurrent.RejectedExecutionException("group push queue full");
                });
        return executor;
    }
}
