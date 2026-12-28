package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoStateEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.FeedbackRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupTodoRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.ReturnRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TodoNudgeRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TodoStateRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupTodoView;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoMemberStateView;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoProgressView;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupTodoService {
    private final GroupMapper groups;
    private final GroupContentMapper content;
    private final GroupAccess access;
    private final GroupPayloadCodec codec;
    private final GroupNotificationService notifications;
    private final AttachmentService attachments;

    public GroupTodoService(GroupMapper groups, GroupContentMapper content, GroupAccess access,
                            GroupPayloadCodec codec, GroupNotificationService notifications,
                            AttachmentService attachments) {
        this.groups = groups;
        this.content = content;
        this.access = access;
        this.codec = codec;
        this.notifications = notifications;
        this.attachments = attachments;
    }

    public Pagination.PageResult<GroupTodoView> list(long userId, Long groupId, Integer limit, Integer offset) {
        if (groupId != null) access.requireActiveMember(groupId, userId);
        Pagination.Page page = Pagination.page(limit, offset);
        long total = content.countVisibleTodos(userId, groupId);
        List<GroupTodoEntity> rows = content.listVisibleTodos(userId, groupId, page.limit(), page.offset());
        if (rows.isEmpty()) return page.result(List.of(), total);
        Map<Long, List<AttachmentView>> attachmentMap = attachments.viewsForGroupTodos(
                rows.stream().map(row -> row.id).toList());
        Map<Long, List<Long>> audiences = new HashMap<>();
        for (var row : content.listTodoAudienceForTodos(rows.stream().map(row -> row.id).toList())) {
            audiences.computeIfAbsent(row.groupTodoId(), key -> new ArrayList<>()).add(row.userId());
        }
        Map<Long, GroupEntity> groupCache = new HashMap<>();
        Map<Long, GroupMemberEntity> memberCache = new HashMap<>();
        List<GroupTodoView> items = new ArrayList<>();
        for (GroupTodoEntity todo : rows) {
            GroupEntity group = groupCache.computeIfAbsent(todo.groupId, groups::findGroup);
            if (group == null) continue;
            GroupMemberEntity viewer = memberCache.computeIfAbsent(todo.groupId,
                    key -> groups.findActiveMember(key, userId));
            List<Long> audience = audiences.getOrDefault(todo.id, List.of());
            items.add(view(todo, group, viewer, audience, userId,
                    attachmentMap.getOrDefault(todo.id, List.of()), false));
        }
        return page.result(items, total);
    }

    @Transactional
    public GroupTodoView get(long userId, long todoId) {
        GroupTodoEntity todo = requireTodo(todoId);
        GroupEntity group = access.requireGroup(todo.groupId);
        GroupMemberEntity viewer = access.requireActiveMember(todo.groupId, userId);
        List<Long> audience = content.listTodoAudience(todo.id);
        boolean inAudience = isInAudience(todo, audience, viewer);
        boolean visible = access.isManager(viewer) || isPublisher(todo, userId) || inAudience;
        if (!visible) throw ApiException.notFound("群待办不存在或无权访问");
        if (inAudience) {
            content.markTodoRead(todoId, userId);
            notifications.markReferenceRead(userId, "todo", Long.toString(todoId));
        }
        return view(todo, group, viewer, audience, userId, attachments.viewsForGroupTodo(todoId), false);
    }

    @Transactional
    public GroupTodoView create(long userId, long groupId, GroupTodoRequest request) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        String title = requireTitle(request.title());
        GroupAccess.validateDueAt(request.due_at());
        String place = GroupAccess.trimToNull(request.place_name());
        GroupAccess.validatePlace(place, request.latitude(), request.longitude());
        String audienceMode = GroupAccess.normalizeAudienceMode(request.audience_mode());
        List<Long> selected = GroupAccess.selectedRecipientIds(audienceMode, request.member_ids(), groupId,
                access.activeMemberIds(groupId), userId);

        long todoId = content.nextTodoId();
        GroupTodoEntity todo = new GroupTodoEntity();
        todo.id = todoId;
        todo.groupId = groupId;
        todo.publisherId = userId;
        todo.dueAt = request.due_at();
        todo.audienceMode = audienceMode;
        todo.protectedPayload = codec.encryptTodo(groupId, todoId,
                new GroupPayloadCodec.GroupTodoValues(title, place, request.latitude(), request.longitude()));
        content.insertTodo(todo);
        if ("selected".equals(audienceMode)) content.addTodoAudience(todoId, selected);
        attachments.bindNewGroupTodo(userId, todoId, request.attachment_ids());
        notifyRecipients(groupId, audienceMode, selected, todo.publisherId, "group_todo_created", Long.toString(todoId),
                "新的群待办", "「" + decryptGroupName(group) + "」发布了待办「" + title + "」。",
                "todo-created:" + todoId, userId);
        return view(content.findTodo(todoId), group, groups.findActiveMember(groupId, userId), selected,
                userId, attachments.viewsForGroupTodo(todoId), false);
    }

    @Transactional
    public GroupTodoView update(long userId, long todoId, GroupTodoRequest request) {
        GroupTodoEntity todo = content.lockTodo(todoId);
        if (todo == null) throw ApiException.notFound("群待办不存在");
        GroupEntity group = access.lockGroup(todo.groupId);
        access.requireManager(todo.groupId, userId);
        String title = requireTitle(request.title());
        GroupAccess.validateDueAt(request.due_at());
        String place = GroupAccess.trimToNull(request.place_name());
        GroupAccess.validatePlace(place, request.latitude(), request.longitude());
        String audienceMode = GroupAccess.normalizeAudienceMode(request.audience_mode());
        long publisherId = todo.publisherId != null ? todo.publisherId : userId;
        List<Long> selected = GroupAccess.selectedRecipientIds(audienceMode, request.member_ids(), todo.groupId,
                access.activeMemberIds(todo.groupId), publisherId);

        todo.dueAt = request.due_at();
        todo.audienceMode = audienceMode;
        todo.protectedPayload = codec.encryptTodo(todo.groupId, todoId,
                new GroupPayloadCodec.GroupTodoValues(title, place, request.latitude(), request.longitude()));
        content.updateTodo(todo);
        content.clearTodoAudience(todoId);
        if ("selected".equals(audienceMode)) content.addTodoAudience(todoId, selected);
        List<Long> recipientIds = recipientIds(todo, selected);
        if (!recipientIds.isEmpty()) content.resetTodoReadsForUsers(todoId, recipientIds);
        if (Boolean.TRUE.equals(request.reset_completion())) {
            if (!recipientIds.isEmpty()) content.resetTodoCompletionForUsers(todoId, recipientIds);
        }
        attachments.bindToGroupTodo(userId, todoId, request.attachment_ids());
        notifyRecipients(todo.groupId, audienceMode, selected, publisherId, "group_todo_updated", Long.toString(todoId),
                "群待办已更新", "「" + decryptGroupName(group) + "」更新了待办「" + title + "」。",
                "todo-updated:" + todoId + ":" + System.currentTimeMillis(), userId);
        return view(content.findTodo(todoId), group, groups.findActiveMember(todo.groupId, userId), selected,
                userId, attachments.viewsForGroupTodo(todoId), false);
    }

    @Transactional
    public DeleteResponse delete(long userId, long todoId) {
        GroupTodoEntity todo = content.lockTodo(todoId);
        if (todo == null) throw ApiException.notFound("群待办不存在");
        GroupEntity group = access.lockGroup(todo.groupId);
        access.requireManager(todo.groupId, userId);
        List<Long> audience = content.listTodoAudience(todo.id);
        notifyRecipients(todo.groupId, todo.audienceMode, audience, todo.publisherId, "group_todo_deleted", Long.toString(todoId),
                "群待办已删除", "「" + decryptGroupName(group) + "」删除了一项群待办。",
                "todo-deleted:" + todoId + ":" + System.currentTimeMillis(), userId);
        attachments.queueForGroupTodo(todoId);
        if (content.deleteTodo(todoId) == 0) throw ApiException.notFound("群待办不存在");
        return new DeleteResponse(true);
    }

    @Transactional
    public GroupTodoView markRead(long userId, long todoId) {
        GroupTodoEntity todo = requireTodo(todoId);
        GroupEntity group = access.requireGroup(todo.groupId);
        GroupMemberEntity viewer = access.requireActiveMember(todo.groupId, userId);
        List<Long> audience = content.listTodoAudience(todoId);
        if (!isInAudience(todo, audience, viewer)) throw ApiException.forbidden("你不在该待办的接收范围内");
        content.markTodoRead(todoId, userId);
        notifications.markReferenceRead(userId, "todo", Long.toString(todoId));
        return view(todo, group, viewer, audience, userId, attachments.viewsForGroupTodo(todoId), false);
    }

    @Transactional
    public GroupTodoView setCompleted(long userId, long todoId, TodoStateRequest request) {
        GroupTodoEntity todo = requireTodo(todoId);
        GroupEntity group = access.requireGroup(todo.groupId);
        GroupMemberEntity viewer = access.requireActiveMember(todo.groupId, userId);
        List<Long> audience = content.listTodoAudience(todoId);
        if (!isInAudience(todo, audience, viewer)) throw ApiException.forbidden("你不在该待办的接收范围内");
        if (!canComplete(todo, viewer)) throw ApiException.unprocessable("待办已截止，且你在发布后加入，仅可查看");
        content.markTodoRead(todoId, userId);
        content.setTodoCompleted(todoId, userId, request.completed());
        notifications.markReferenceRead(userId, "todo", Long.toString(todoId));
        return view(todo, group, viewer, audience, userId, attachments.viewsForGroupTodo(todoId), false);
    }

    public TodoProgressView progress(long userId, long todoId) {
        GroupTodoEntity todo = requireTodo(todoId);
        GroupMemberEntity viewer = access.requireActiveMember(todo.groupId, userId);
        if (!access.isManager(viewer) && !isPublisher(todo, userId)) {
            throw ApiException.forbidden("仅群主、管理员或发布人可查看完成情况");
        }
        return buildProgress(todo);
    }

    @Transactional
    public TodoProgressView nudge(long userId, long todoId, TodoNudgeRequest request) {
        GroupTodoEntity todo = requireTodo(todoId);
        access.requireActiveMember(todo.groupId, userId);
        if (!isPublisher(todo, userId)) throw ApiException.forbidden("仅发布人可催办成员");
        String type = request.type() == null ? "" : request.type().trim().toLowerCase(java.util.Locale.ROOT);
        if (!"read".equals(type) && !"complete".equals(type)) {
            throw ApiException.unprocessable("催办类型只能是 read 或 complete");
        }
        TodoProgressView current = buildProgress(todo);
        List<Long> pending = current.members().stream()
                .filter(member -> "active".equals(member.member_status()))
                .filter(member -> "read".equals(type) ? !member.read() : !member.completed())
                .map(TodoMemberStateView::user_id).toList();
        if (pending.isEmpty()) return current;
        for (Long targetId : pending) {
            if ("read".equals(type)) content.upsertTodoReadReminder(todo.id, targetId);
            else content.upsertTodoCompletionReminder(todo.id, targetId);
        }
        GroupEntity group = access.requireGroup(todo.groupId);
        String title = codec.decryptTodo(todo.groupId, todo.id, todo.protectedPayload).title();
        String action = "read".equals(type) ? "尚未查看" : "尚未完成";
        notifications.notifyUsers(pending, todo.groupId,
                "read".equals(type) ? "group_todo_read_nudged" : "group_todo_completion_nudged",
                "todo", Long.toString(todo.id), "read".equals(type) ? "群待办待查看" : "群待办待完成",
                "「" + decryptGroupName(group) + "」的待办「" + title + "」" + action + "，请及时处理。",
                "todo-" + type + "-nudged:" + todo.id + ":" + System.currentTimeMillis());
        return buildProgress(todo);
    }

    private TodoProgressView buildProgress(GroupTodoEntity todo) {
        List<GroupMemberEntity> allMembers = groups.listAllMembers(todo.groupId);
        Map<Long, GroupMemberEntity> memberMap = new HashMap<>();
        for (GroupMemberEntity member : allMembers) memberMap.put(member.userId, member);
        List<Long> audience = content.listTodoAudience(todo.id);
        LinkedHashSet<Long> activeRecipients = new LinkedHashSet<>();
        for (GroupMemberEntity member : allMembers) {
            if (isInAudience(todo, audience, member)) activeRecipients.add(member.userId);
        }
        Map<Long, GroupTodoStateEntity> states = new LinkedHashMap<>();
        for (GroupTodoStateEntity state : content.listTodoStates(todo.id)) states.put(state.userId, state);
        LinkedHashSet<Long> displayedRecipients = new LinkedHashSet<>(activeRecipients);
        for (Long stateUserId : states.keySet()) {
            if (!activeRecipients.contains(stateUserId)) displayedRecipients.add(stateUserId);
        }
        Map<Long, UserPublicEntity> users = usersByIds(List.copyOf(displayedRecipients));
        List<TodoMemberStateView> members = displayedRecipients.stream().map(id -> {
            GroupMemberEntity membership = memberMap.get(id);
            GroupTodoStateEntity state = states.get(id);
            UserPublicEntity user = users.get(id);
            boolean read = state != null && state.readAt != null;
            boolean completed = state != null && Boolean.TRUE.equals(state.completed);
            var payload = payload(todo, id, state);
            return new TodoMemberStateView(id, user == null ? null : user.chronoflowNumber,
                    access.displayName(user), access.avatarUrl(user == null ? null : user.avatarKey),
                    membership == null ? null : membership.status, read, state == null ? null : state.readAt,
                    state == null ? null : state.readRemindedAt, completed,
                    state == null ? null : state.completedAt, state == null ? null : state.completedRemindedAt,
                    payload.feedback(),
                    state == null ? null : state.feedbackAt, payload.returnReason(),
                    state == null ? null : state.returnedAt,
                    membership != null && canComplete(todo, membership));
        }).toList();
        int readCount = (int) activeRecipients.stream()
                .filter(id -> states.get(id) != null && states.get(id).readAt != null).count();
        int completedCount = (int) activeRecipients.stream()
                .filter(id -> states.get(id) != null && Boolean.TRUE.equals(states.get(id).completed)).count();
        return new TodoProgressView(todo.id, activeRecipients.size(), readCount, completedCount, members);
    }

    @Transactional
    public TodoMemberStateView feedback(long actorId, long todoId, long targetUserId, FeedbackRequest request) {
        GroupTodoEntity todo = requireTodo(todoId);
        access.requireManager(todo.groupId, actorId);
        requireRelevantMember(todo, targetUserId);
        String value = GroupAccess.trimToNull(request.feedback());
        String encrypted = value == null ? null : codec.encryptTodoMember(todo.groupId, todoId, targetUserId,
                new GroupPayloadCodec.TodoMemberValues(value, null));
        content.setTodoFeedback(todoId, targetUserId, encrypted);
        if (value != null) {
            String title = codec.decryptTodo(todo.groupId, todoId, todo.protectedPayload).title();
            notifications.notifyUsers(List.of(targetUserId), todo.groupId, "group_todo_feedback", "todo",
                    Long.toString(todoId), "收到待办反馈", "「" + title + "」：" + value,
                    "todo-feedback:" + todoId + ":" + targetUserId + ":" + System.currentTimeMillis());
        }
        return memberState(todo, targetUserId, content.findTodoState(todoId, targetUserId));
    }

    @Transactional
    public TodoMemberStateView returnTodo(long actorId, long todoId, long targetUserId, ReturnRequest request) {
        GroupTodoEntity todo = requireTodo(todoId);
        access.requireManager(todo.groupId, actorId);
        requireRelevantMember(todo, targetUserId);
        GroupTodoStateEntity state = content.findTodoState(todoId, targetUserId);
        if (state == null || !Boolean.TRUE.equals(state.completed)) {
            throw ApiException.unprocessable("该成员尚未完成待办");
        }
        String reason = request.reason().trim();
        String encrypted = codec.encryptTodoMember(todo.groupId, todoId, targetUserId,
                new GroupPayloadCodec.TodoMemberValues(null, reason));
        content.returnTodo(todoId, targetUserId, encrypted);
        String title = codec.decryptTodo(todo.groupId, todoId, todo.protectedPayload).title();
        notifications.notifyUsers(List.of(targetUserId), todo.groupId, "group_todo_returned", "todo",
                Long.toString(todoId), "待办被退回", "「" + title + "」：" + reason,
                "todo-returned:" + todoId + ":" + targetUserId + ":" + System.currentTimeMillis());
        return memberState(todo, targetUserId, content.findTodoState(todoId, targetUserId));
    }

    private GroupTodoView view(GroupTodoEntity todo, GroupEntity group, GroupMemberEntity viewer,
                               List<Long> audience, long userId, List<AttachmentView> attachmentViews,
                               boolean includeHistory) {
        boolean manager = access.isManager(viewer);
        boolean publisher = isPublisher(todo, userId);
        boolean inAudience = isInAudience(todo, audience, viewer);
        boolean visible = manager || publisher || inAudience;
        if (!visible) throw ApiException.notFound("群待办不存在或无权访问");
        var values = codec.decryptTodo(todo.groupId, todo.id, todo.protectedPayload);
        GroupTodoStateEntity state = inAudience ? content.findTodoState(todo.id, userId) : null;
        var memberPayload = payload(todo, userId, state);
        boolean read = state != null && state.readAt != null;
        boolean completed = state != null && Boolean.TRUE.equals(state.completed);
        Integer readCount = null, completedCount = null, recipientCount = null;
        if (manager || publisher) {
            List<Long> recipientIds = recipientIds(todo, audience);
            Map<Long, GroupTodoStateEntity> states = new HashMap<>();
            for (GroupTodoStateEntity row : content.listTodoStates(todo.id)) states.put(row.userId, row);
            recipientCount = recipientIds.size();
            readCount = (int) recipientIds.stream()
                    .filter(id -> states.get(id) != null && states.get(id).readAt != null).count();
            completedCount = (int) recipientIds.stream()
                    .filter(id -> states.get(id) != null && Boolean.TRUE.equals(states.get(id).completed)).count();
        }
        return new GroupTodoView(todo.id, todo.groupId, decryptGroupName(group), manager, todo.publisherId,
                values.title(), todo.dueAt, values.placeName(), values.latitude(), values.longitude(),
                todo.audienceMode, (manager || publisher) && "selected".equals(todo.audienceMode) ? audience : null,
                attachmentViews, inAudience, canComplete(todo, viewer), read, completed,
                state == null ? null : state.completedAt, memberPayload.feedback(),
                state == null ? null : state.feedbackAt, memberPayload.returnReason(),
                state == null ? null : state.returnedAt, readCount, completedCount, recipientCount);
    }

    private TodoMemberStateView memberState(GroupTodoEntity todo, long userId, GroupTodoStateEntity state) {
        UserPublicEntity user = groups.findUser(userId);
        GroupMemberEntity membership = groups.findMember(todo.groupId, userId);
        var payload = payload(todo, userId, state);
        return new TodoMemberStateView(userId, user == null ? null : user.chronoflowNumber,
                access.displayName(user), access.avatarUrl(user == null ? null : user.avatarKey),
                membership == null ? null : membership.status,
                state != null && state.readAt != null, state == null ? null : state.readAt,
                state == null ? null : state.readRemindedAt,
                state != null && Boolean.TRUE.equals(state.completed), state == null ? null : state.completedAt,
                state == null ? null : state.completedRemindedAt,
                payload.feedback(), state == null ? null : state.feedbackAt, payload.returnReason(),
                state == null ? null : state.returnedAt, membership != null && canComplete(todo, membership));
    }

    private GroupPayloadCodec.TodoMemberValues payload(GroupTodoEntity todo, long userId,
                                                       GroupTodoStateEntity state) {
        if (state == null) return new GroupPayloadCodec.TodoMemberValues(null, null);
        String feedback = state.feedbackPayload == null ? null
                : codec.decryptTodoMember(todo.groupId, todo.id, userId, state.feedbackPayload).feedback();
        String returnReason = state.returnReasonPayload == null ? null
                : codec.decryptTodoMember(todo.groupId, todo.id, userId, state.returnReasonPayload).returnReason();
        return new GroupPayloadCodec.TodoMemberValues(feedback, returnReason);
    }

    private void requireRelevantMember(GroupTodoEntity todo, long userId) {
        GroupMemberEntity member = groups.findActiveMember(todo.groupId, userId);
        if (member == null) throw ApiException.unprocessable("该成员不是当前群成员");
        if (!isInAudience(todo, content.listTodoAudience(todo.id), member)) {
            throw ApiException.unprocessable("该成员不在待办接收范围内");
        }
    }

    private boolean isInAudience(GroupTodoEntity todo, List<Long> audience, GroupMemberEntity viewer) {
        if (viewer == null || !"active".equals(viewer.status) || isPublisher(todo, viewer.userId)) return false;
        return "all".equals(todo.audienceMode) || audience.contains(viewer.userId);
    }

    private boolean canComplete(GroupTodoEntity todo, GroupMemberEntity member) {
        if (member == null || !"active".equals(member.status)) return false;
        if (isPublisher(todo, member.userId)) return false;
        boolean inAudience = "all".equals(todo.audienceMode)
                || content.listTodoAudience(todo.id).contains(member.userId);
        if (!inAudience) return false;
        if (todo.dueAt == null) return true;
        if (!todo.dueAt.isBefore(OffsetDateTime.now(ZoneOffset.UTC))) return true;
        return member.joinedAt != null && todo.createdAt != null && !member.joinedAt.isAfter(todo.createdAt);
    }

    private List<Long> recipientIds(GroupTodoEntity todo, List<Long> audience) {
        if ("selected".equals(todo.audienceMode)) {
            List<Long> active = access.activeMemberIds(todo.groupId);
            return audience.stream().filter(active::contains)
                    .filter(id -> !isPublisher(todo, id)).toList();
        }
        return access.activeMemberIds(todo.groupId).stream()
                .filter(id -> !isPublisher(todo, id)).toList();
    }

    private void notifyRecipients(long groupId, String audienceMode, List<Long> selected, Long publisherId,
                                  String kind, String referenceId, String title, String body,
                                  String dedupeSeed, long actorId) {
        LinkedHashSet<Long> recipients = new LinkedHashSet<>();
        for (GroupMemberEntity member : access.activeMembers(groupId)) {
            if (member.userId == actorId) continue;
            if (publisherId != null && member.userId.equals(publisherId)) continue;
            if ("all".equals(audienceMode) || (selected != null && selected.contains(member.userId))) {
                recipients.add(member.userId);
            }
        }
        notifications.notifyUsers(recipients, groupId, kind, "todo", referenceId, title, body, dedupeSeed);
    }

    private static boolean isPublisher(GroupTodoEntity todo, long userId) {
        return todo.publisherId != null && todo.publisherId == userId;
    }

    private GroupTodoEntity requireTodo(long todoId) {
        GroupTodoEntity todo = content.findTodo(todoId);
        if (todo == null) throw ApiException.notFound("群待办不存在");
        return todo;
    }

    private String decryptGroupName(GroupEntity group) {
        return codec.decryptGroup(group.id, group.protectedPayload).name();
    }

    private String requireTitle(String value) {
        String title = value == null ? "" : value.trim();
        if (title.isEmpty()) throw ApiException.unprocessable("待办标题不能为空");
        if (title.length() > 300) throw ApiException.unprocessable("待办标题不能超过 300 个字符");
        return title;
    }

    private Map<Long, UserPublicEntity> usersByIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return Map.of();
        Map<Long, UserPublicEntity> result = new HashMap<>();
        for (UserPublicEntity user : groups.findUsersByIds(ids)) result.put(user.id, user);
        return result;
    }
}
