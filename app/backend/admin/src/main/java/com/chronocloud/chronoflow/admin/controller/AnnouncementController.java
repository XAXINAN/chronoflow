package com.chronocloud.chronoflow.admin.controller;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public app announcements (no login required); admins publish and switch them off. */
@RestController
public class AnnouncementController {
    private static final int FIRST_SOFTWARE_UPDATE_VERSION = 11;
    private static final ObjectMapper JSON = new ObjectMapper();
    private final JdbcTemplate jdbc;

    public AnnouncementController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/app/announcements")
    public List<Map<String, Object>> active(@RequestParam(defaultValue = "android") String platform,
            @RequestParam(name = "version_code", defaultValue = "0") int versionCode) {
        if (!"android".equals(platform)) return List.of();
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, kind, level, title, body, dismissible, action_label, action_url
                  FROM app_announcements
                 WHERE active = true AND (expires_at IS NULL OR expires_at > now())
                   AND (min_version_code IS NULL OR min_version_code <= ?)
                   AND (max_version_code IS NULL OR max_version_code >= ?)
                 ORDER BY CASE kind WHEN 'software_update' THEN 0 ELSE 1 END,
                          CASE level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, id DESC
                 LIMIT 5
                """, versionCode, versionCode);
        Map<String, Object> update = null;
        for (Map<String, Object> row : rows) {
            if ("software_update".equals(row.get("kind"))) {
                if (update == null) update = currentUpdateMetadata();
                if (!update.isEmpty()) row.put("update", update);
            }
        }
        return rows;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> currentUpdateMetadata() {
        try (InputStream stream = AnnouncementController.class.getResourceAsStream("/app_version.json")) {
            if (stream == null) return Map.of();
            return JSON.readValue(stream, Map.class);
        } catch (Exception exception) {
            return Map.of();
        }
    }

    @GetMapping("/admin/announcements")
    public List<Map<String, Object>> list(@AuthenticationPrincipal AdminPrincipal admin) {
        requireAnnouncementManager(admin);
        return jdbc.queryForList("""
                SELECT id, kind, level, title, body, dismissible, action_label, action_url,
                       min_version_code, max_version_code, active, created_at
                  FROM app_announcements ORDER BY id DESC LIMIT 100
                """);
    }

    @PostMapping("/admin/announcements")
    public Map<String, Object> create(@AuthenticationPrincipal AdminPrincipal admin,
            @RequestBody Map<String, Object> body) {
        requireAnnouncementManager(admin);
        String title = text(body.get("title"), 200, true);
        String text = text(body.get("body"), 4000, true);
        String kind = text(body.get("kind"), 32, false);
        if (kind.isEmpty()) kind = "notice";
        if (!List.of("notice", "software_update").contains(kind)) throw ApiException.unprocessable("公告类型无效");
        String level = text(body.get("level"), 16, false);
        if (!List.of("info", "warning", "critical").contains(level)) throw ApiException.unprocessable("公告级别无效");
        String actionLabel = text(body.get("action_label"), 40, false);
        String actionUrl = text(body.get("action_url"), 1000, false);
        if ("software_update".equals(kind) && (!actionLabel.isEmpty() || !actionUrl.isEmpty())) {
            throw ApiException.unprocessable("软件更新公告不需要外链动作");
        }
        if (!actionUrl.isEmpty() && !actionUrl.startsWith("https://chronocloud.top/")) {
            throw ApiException.unprocessable("公告链接只允许官方 HTTPS 地址");
        }
        Integer min = number(body.get("min_version_code"));
        Integer max = number(body.get("max_version_code"));
        if ("software_update".equals(kind) && (min == null || min < FIRST_SOFTWARE_UPDATE_VERSION)) {
            throw ApiException.unprocessable("软件更新公告仅支持 versionCode 11 及以上版本");
        }
        boolean dismissible = body.get("dismissible") == null || Boolean.TRUE.equals(body.get("dismissible"));
        Long id = jdbc.queryForObject("""
                INSERT INTO app_announcements(kind, title, body, level, dismissible, action_label, action_url,
                                              min_version_code, max_version_code)
                VALUES (?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?, ?) RETURNING id
                """, Long.class, kind, title, text, level, dismissible, actionLabel, actionUrl, min, max);
        audit(admin, "announcement.create", id);
        return Map.of("id", id);
    }

    @PatchMapping("/admin/announcements/{id}")
    public Map<String, Object> setActive(@AuthenticationPrincipal AdminPrincipal admin,
            @PathVariable long id, @RequestBody Map<String, Object> body) {
        requireAnnouncementManager(admin);
        boolean active = Boolean.TRUE.equals(body.get("active"));
        int updated = jdbc.update("UPDATE app_announcements SET active = ?, updated_at = now() WHERE id = ?", active, id);
        if (updated == 0) throw ApiException.notFound("公告不存在");
        audit(admin, active ? "announcement.activate" : "announcement.deactivate", id);
        return Map.of("id", id, "active", active);
    }

    private void audit(AdminPrincipal admin, String action, long id) {
        jdbc.update("""
                INSERT INTO audit_logs(id, actor_admin_id, actor_kind, action, target_type, target_id, result)
                VALUES (nextval('audit_logs_id_seq'), ?, 'admin', ?, 'announcement', ?, 'success')
                """, admin.id(), action, Long.toString(id));
    }

    private static void requireAnnouncementManager(AdminPrincipal admin) {
        if (admin == null || !java.util.Set.of("super_admin", "platform_admin").contains(admin.role())) throw ApiException.forbidden("无权限");
    }

    private static String text(Object value, int max, boolean required) {
        String s = value == null ? "" : String.valueOf(value).trim();
        if (required && s.isEmpty()) throw ApiException.unprocessable("标题和正文不能为空");
        if (s.length() > max) throw ApiException.unprocessable("字段过长");
        return s;
    }

    private static Integer number(Object value) {
        if (value == null || String.valueOf(value).isBlank()) return null;
        int n = Integer.parseInt(String.valueOf(value));
        if (n < 0) throw ApiException.unprocessable("版本号无效");
        return n;
    }
}
