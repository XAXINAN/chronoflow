package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.RetentionMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 组织反馈与部门审计的到期清理任务。
 *
 * <p>保留期按 {@code docs/product.md} 的 24 个月策略，仅删除超过阈值的记录：
 * <ul>
 *   <li>{@code chronoflow.retention.enabled}（默认 false）：未显式开启时不做任何删除；</li>
 *   <li>{@code chronoflow.retention.feedback-months} / {@code audit-months}（默认 24）；</li>
 *   <li>{@code chronoflow.retention.batch-size}（默认 500）：每批删除量，循环直到没有剩余；</li>
 *   <li>{@code chronoflow.retention.interval-ms}（默认 3600000）：调度间隔。</li>
 * </ul>
 *
 * <p>日志只记录删除数量，不包含人员、反馈或审计内容。{@code organization_notifications}
 * 不在清理范围内：它是用户可见的站内通知（含已读状态），产品保留表未给出期限，
 * 删除会让用户丢失可能仍需查看的通知，需另行确认保留策略后再实现。
 */
@Service
public class RetentionService {
    private static final Logger log = LoggerFactory.getLogger(RetentionService.class);
    private static final int MAX_BATCH = 10_000;

    private final RetentionMapper mapper;
    private final boolean enabled;
    private final int feedbackMonths;
    private final int auditMonths;
    private final int batchSize;

    public RetentionService(RetentionMapper mapper,
            @Value("${chronoflow.retention.enabled:false}") boolean enabled,
            @Value("${chronoflow.retention.feedback-months:24}") int feedbackMonths,
            @Value("${chronoflow.retention.audit-months:24}") int auditMonths,
            @Value("${chronoflow.retention.batch-size:500}") int batchSize) {
        this.mapper = mapper;
        this.enabled = enabled;
        this.feedbackMonths = Math.max(1, feedbackMonths);
        this.auditMonths = Math.max(1, auditMonths);
        this.batchSize = Math.min(Math.max(1, batchSize), MAX_BATCH);
    }

    /** 定时入口：默认关闭；异常只记录日志，不影响调度线程。 */
    @Scheduled(fixedDelayString = "${chronoflow.retention.interval-ms:3600000}")
    public void purgeExpiredRecords() {
        if (!enabled) return;
        try {
            Map<String, Integer> deleted = purgeOnce();
            log.info("retention purge finished: feedback={}, departmentAudits={}", deleted.get("feedback"), deleted.get("department_audits"));
        } catch (RuntimeException failure) {
            log.warn("retention purge failed", failure);
        }
    }

    public Map<String, Integer> purgeOnce() {
        return purgeOnce(OffsetDateTime.now(ZoneOffset.UTC));
    }

    /** 可见性仅用于测试与运维手动触发：以给定时间作为保留期计算的参考点。 */
    public Map<String, Integer> purgeOnce(OffsetDateTime reference) {
        Map<String, Integer> deleted = new LinkedHashMap<>();
        if (!enabled) {
            deleted.put("feedback", 0);
            deleted.put("department_audits", 0);
            return deleted;
        }
        int feedback = purge(mapper::deleteFeedbackBefore, reference.minusMonths(feedbackMonths), "organization_feedback");
        int audits = purge(mapper::deleteAuditsBefore, reference.minusMonths(auditMonths), "department_audits");
        deleted.put("feedback", feedback);
        deleted.put("department_audits", audits);
        return deleted;
    }

    private int purge(BatchDeleter deleter, OffsetDateTime cutoff, String table) {
        int total = 0;
        int deleted;
        do {
            deleted = deleter.delete(cutoff, batchSize);
            if (deleted > 0) {
                total += deleted;
                log.info("retention removed {} rows from {} (cutoff {})", deleted, table, cutoff);
            }
        } while (deleted == batchSize);
        return total;
    }

    @FunctionalInterface
    private interface BatchDeleter {
        int delete(OffsetDateTime cutoff, int batch);
    }
}
