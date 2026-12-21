package com.chronocloud.chronoflow.platform.repository;

import com.chronocloud.chronoflow.common.audit.AuditWriter;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.platform.mapper.PlatformAccountMapper;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountDetailResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.AccountResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.LegacyUserResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.PageResponse;
import com.chronocloud.chronoflow.platform.model.PlatformResponses.StatusHistoryResponse;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class PlatformAccountRepository {
    private final PlatformAccountMapper mapper;
    private final ContactData contacts;
    private final com.fasterxml.jackson.databind.ObjectMapper json;
    private final AuditWriter audit;

    public PlatformAccountRepository(PlatformAccountMapper mapper, ContactData contacts,
            com.fasterxml.jackson.databind.ObjectMapper json, AuditWriter audit) {
        this.mapper = mapper;
        this.contacts = contacts;
        this.json = json;
        this.audit = audit;
    }

    public PageResponse<AccountResponse> list(String q, String status, int page, int size) {
        String text = q == null || q.isBlank() ? null : q.strip();
        Long id = text != null && text.matches("\\d{1,18}") ? Long.parseLong(text) : null;
        String term = text == null ? null : contacts.phoneFragment(text);
        int total = mapper.count(term, text, id, status);
        List<AccountResponse> items = mapper.list(term, text, id, status, size, (long) (page - 1) * size)
                .stream().map(this::basic).toList();
        return new PageResponse<>(total, items);
    }

    public AccountDetailResponse detail(long userId) {
        var user = mapper.find(userId);
        if (user == null) throw ApiException.notFound("用户不存在");
        AccountResponse base = basic(user);
        List<StatusHistoryResponse> history = mapper.statusHistory(Long.toString(userId)).stream()
                .map(a -> new StatusHistoryResponse(a.id(), a.actorKind(), a.action(), a.targetType(),
                        a.targetId(), a.result(), a.reason(), parseDetail(a.detail()), a.createdAt()))
                .toList();
        return new AccountDetailResponse(base.id(), base.phone_masked(), base.chronoflow_number(),
                base.nickname(), base.disabled(), base.created_at(), mapper.verified(userId), history);
    }

    public PageResponse<LegacyUserResponse> legacyUsers(int page, int size) {
        int total = mapper.legacyCount();
        List<LegacyUserResponse> items = mapper.legacyUsers(size, (long) (page - 1) * size).stream()
                .map(u -> new LegacyUserResponse(u.id(), contacts.decryptPhone(u.id(), u.phone()),
                        u.disabled(), u.createdAt()))
                .toList();
        return new PageResponse<>(total, items);
    }

    public Boolean lockStatus(long userId) { return mapper.lockStatus(userId); }
    public void changeStatus(long userId, boolean disabled) { mapper.changeStatus(userId, disabled); }
    public void recordStatusChange(long adminId, long userId, String reason, String detail) {
        audit.write(adminId, "platform_admin", "user.status_change", "user", Long.toString(userId),
                "success", reason, detail, OffsetDateTime.now(ZoneOffset.UTC));
    }

    private Object parseDetail(String detail) {
        if (detail == null) return null;
        try { return json.readValue(detail, Object.class); }
        catch (Exception ignored) { return null; }
    }

    private AccountResponse basic(PlatformAccountMapper.UserRow user) {
        String phone = contacts.decryptPhone(user.id(), user.phone());
        String nickname = user.nickname() == null
                ? phone.substring(Math.max(0, phone.length() - 4)) + "用户" : user.nickname();
        return new AccountResponse(user.id(), mask(phone), user.chronoflowNumber(), nickname,
                user.disabled(), user.createdAt());
    }

    private String mask(String value) {
        return value == null ? "" : value.length() < 7 ? "***"
                : value.substring(0, 3) + "****" + value.substring(value.length() - 4);
    }
}
