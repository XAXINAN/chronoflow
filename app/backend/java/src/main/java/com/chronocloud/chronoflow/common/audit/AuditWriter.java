package com.chronocloud.chronoflow.common.audit;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Single insert path for the append-only audit log (JSONB detail). */
@Component
public class AuditWriter {
    private final JdbcTemplate jdbc;

    public AuditWriter(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void write(Long actorAdminId, String actorKind, String action, String targetType,
                      String targetId, String result, String reason, String detailJson) {
        write(actorAdminId, actorKind, action, targetType, targetId, result, reason, detailJson,
                OffsetDateTime.now(ZoneOffset.UTC));
    }

    public void write(Long actorAdminId, String actorKind, String action, String targetType,
                      String targetId, String result, String reason, String detailJson,
                      OffsetDateTime createdAt) {
        jdbc.update("INSERT INTO audit_logs(actor_admin_id,actor_kind,action,target_type,target_id,"
                        + "result,reason,detail,created_at) VALUES (?,?,?,?,?,?,?,CAST(? AS jsonb),?)",
                actorAdminId, actorKind, action, targetType, targetId, result, reason, detailJson, createdAt);
    }
}
