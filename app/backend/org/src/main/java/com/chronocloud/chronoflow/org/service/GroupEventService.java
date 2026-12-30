package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.attachment.service.AttachmentViews;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.event.domain.OccurrenceCalculator;
import com.chronocloud.chronoflow.event.domain.RecurrenceRule;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventExceptionEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventReadEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventReminderEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.EventReminderRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupEventRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.EventReadMemberView;
import com.chronocloud.chronoflow.org.model.GroupResponses.EventReadStatusView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupEventView;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupEventService {
    private static final List<String> SCOPES = List.of("occurrence", "following", "series");

    private final GroupMapper groups;
    private final GroupContentMapper content;
    private final GroupAccess access;
    private final GroupPayloadCodec codec;
    private final GroupNotificationService notifications;
    private final AttachmentService attachments;
    private final ObjectMapper json;

    public GroupEventService(GroupMapper groups, GroupContentMapper content, GroupAccess access,
                             GroupPayloadCodec codec, GroupNotificationService notifications,
                             AttachmentService attachments, ObjectMapper json) {
        this.groups = groups;
        this.content = content;
        this.access = access;
        this.codec = codec;
        this.notifications = notifications;
        this.attachments = attachments;
        this.json = json;
    }

    public Pagination.PageResult<GroupEventView> list(long userId, Long groupId, OffsetDateTime rangeStart,
                                                      OffsetDateTime rangeEnd, Integer limit, Integer offset) {
        if (groupId != null) access.requireActiveMember(groupId, userId);
        Pagination.Page page = Pagination.page(limit, offset);
        OffsetDateTime start = rangeStart == null ? OffsetDateTime.now(ZoneOffset.UTC).minusYears(1) : rangeStart;
        OffsetDateTime end = rangeEnd == null ? OffsetDateTime.now(ZoneOffset.UTC).plusYears(1) : rangeEnd;
        if (!end.isAfter(start)) throw ApiException.unprocessable("结束时间必须晚于开始时间");
        List<GroupEventEntity> rows = content.listVisibleEventsForFeed(userId, groupId);
        if (rows.isEmpty()) return page.result(List.of(), 0);
        Map<Long, AttachmentViews.GroupEventAttachmentSet> attachmentMap = attachments.viewsForGroupEvents(
                rows.stream().map(row -> row.id).toList());
        Map<Long, GroupEntity> groupCache = new HashMap<>();
        Map<Long, GroupMemberEntity> memberCache = new HashMap<>();
        Map<Long, List<Long>> audienceCache = new HashMap<>();
        List<GroupEventView> items = new ArrayList<>();
        for (GroupEventEntity row : rows) {
            GroupEntity group = groupCache.computeIfAbsent(row.groupId, groups::findGroup);
            if (group == null) continue;
            GroupMemberEntity viewer = memberCache.computeIfAbsent(row.groupId,
                    key -> groups.findActiveMember(key, userId));
            List<Long> audience = audienceCache.computeIfAbsent(row.id, content::listEventAudience);
            items.addAll(expand(row, group, viewer, audience, rangeStart == null ? start : rangeStart,
                    rangeEnd == null ? end : rangeEnd, userId,
                    attachmentMap.getOrDefault(row.id, AttachmentViews.GroupEventAttachmentSet.EMPTY)));
        }
        items.sort(Comparator.comparing(this::sortTime).thenComparing(GroupEventView::id));
        int from = Math.min(page.offset(), items.size());
        int to = Math.min(from + page.limit(), items.size());
        return page.result(List.copyOf(items.subList(from, to)), items.size());
    }

    @Transactional
    public GroupEventView get(long userId, long eventId, LocalDate occurrenceDate) {
        GroupEventEntity event = requireEvent(eventId);
        GroupMemberEntity viewer = access.requireActiveMember(event.groupId, userId);
        GroupEntity group = access.requireGroup(event.groupId);
        LocalDate date = occurrenceDate == null ? anchorDate(event) : occurrenceDate;
        List<Long> audience = content.listEventAudience(eventId);
        if (!access.isManager(viewer) && !isPublisher(event, userId) && !isAudience(event, audience, viewer)) {
            throw ApiException.notFound("群日程不存在或无权访问");
        }
        ensureOccurrence(event, storedRule(event.recurrence, anchor(event)), date);
        if (isAudience(event, audience, viewer)) markReadInternal(event, date, userId);
        GroupEventView view = occurrenceView(event, group, viewer, audience, date, userId,
                attachments.viewsForGroupEvent(eventId));
        if (view == null) throw ApiException.notFound("日程不存在");
        return view;
    }

    @Transactional
    public GroupEventView create(long userId, long groupId, GroupEventRequest request) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        Validated validated = validate(request);
        List<Long> activeMemberIds = access.activeMemberIds(groupId);
        String audienceMode = GroupAccess.normalizeAudienceMode(request.audience_mode());
        List<Long> selected = GroupAccess.selectedRecipientIds(audienceMode, request.member_ids(), groupId,
                activeMemberIds, userId);

        long eventId = content.nextEventId();
        GroupEventEntity event = new GroupEventEntity();
        event.id = eventId;
        event.groupId = groupId;
        event.publisherId = userId;
        event.startAt = validated.startAt();
        event.endAt = validated.endAt();
        event.recurrence = validated.recurrenceJson();
        event.defaultReminderMinutes = request.reminder_minutes();
        event.audienceMode = audienceMode;
        event.protectedPayload = codec.encryptEvent(groupId, eventId, validated.values());
        content.insertEvent(event);
        if ("selected".equals(audienceMode)) content.addEventAudience(eventId, selected);
        attachments.bindNewGroupEvent(userId, eventId, request.attachment_ids());
        notifyVisible(group, audienceMode, selected, event.publisherId, "group_event_created", "event", Long.toString(eventId),
                "新的群日程", "「" + decryptGroupName(group) + "」发布了日程「" + validated.values().title() + "」。",
                "event-created:" + eventId, userId);
        return occurrenceView(content.findEvent(eventId), group, groups.findActiveMember(groupId, userId),
                selected, anchorDate(event), userId, attachments.viewsForGroupEvent(eventId));
    }

    @Transactional
    public GroupEventView update(long userId, long eventId, GroupEventRequest request, String scope,
                                 LocalDate occurrenceDate) {
        GroupEventEntity event = content.lockEvent(eventId);
        if (event == null) throw ApiException.notFound("群日程不存在");
        GroupEntity group = access.lockGroup(event.groupId);
        access.requireManager(event.groupId, userId);
        String normalizedScope = normalizeScope(scope);
        RecurrenceRule existingRule = storedRule(event.recurrence, anchor(event));
        if ("occurrence".equals(normalizedScope) && existingRule != null) {
            return updateOccurrence(userId, event, group, request, requireDate(occurrenceDate));
        }
        if ("following".equals(normalizedScope) && existingRule != null) {
            return updateFollowing(userId, event, group, request, requireDate(occurrenceDate));
        }
        return updateSeries(userId, event, group, request);
    }

    @Transactional
    public DeleteResponse delete(long userId, long eventId, String scope, LocalDate occurrenceDate) {
        GroupEventEntity event = content.lockEvent(eventId);
        if (event == null) throw ApiException.notFound("群日程不存在");
        access.lockGroup(event.groupId);
        access.requireManager(event.groupId, userId);
        String normalizedScope = normalizeScope(scope);
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        if ("series".equals(normalizedScope) || rule == null) {
            return deleteSeries(userId, event, rule == null ? null : occurrenceDate);
        }
        LocalDate date = requireDate(occurrenceDate);
        if ("following".equals(normalizedScope)) {
            ensureOccurrence(event, rule, date);
            if (date.equals(anchorDate(event))) return deleteSeries(userId, event, null);
            RecurrenceRule shortened = endBefore(rule, anchor(event), date);
            event.recurrence = RecurrenceRule.toStoredJson(json, shortened, anchor(event));
            content.updateEvent(event);
            content.deleteEventExceptionsFrom(event.id, date);
            content.invalidateReadsFrom(event.id, date);
            content.deleteRemindersFrom(event.id, date);
            content.deleteEventNudgesFrom(event.id, date);
            attachments.clearGroupEventOccurrenceLinksFrom(event.id, date);
            notifyVisible(event.groupId, event.audienceMode, content.listEventAudience(event.id), event.publisherId,
                    "group_event_deleted", "event", Long.toString(event.id), "群日程已调整",
                    "「" + decryptGroupName(access.requireGroup(event.groupId)) + "」的某日程已调整。",
                    "event-following-delete:" + event.id + ":" + date, userId);
            return new DeleteResponse(true);
        }
        ensureOccurrence(event, rule, date);
        GroupEventExceptionEntity exception = new GroupEventExceptionEntity();
        exception.groupEventId = event.id;
        exception.occurrenceDate = date;
        exception.cancelled = true;
        content.upsertEventException(exception);
        content.invalidateOccurrenceReads(event.id, date);
        content.deleteReminder(event.id, date);
        content.deleteEventNudges(event.id, date);
        attachments.deleteGroupEventOccurrenceLinks(event.id, date);
        notifyVisible(event.groupId, event.audienceMode, content.listEventAudience(event.id), event.publisherId,
                "group_event_deleted", "event", notificationReference(event.id, date), "群日程已取消",
                "「" + decryptGroupName(access.requireGroup(event.groupId)) + "」取消了 "
                        + date + " 的日程。", "event-occurrence-delete:" + event.id + ":" + date, userId);
        return new DeleteResponse(true);
    }

    @Transactional
    public GroupEventView markRead(long userId, long eventId, LocalDate occurrenceDate) {
        GroupEventEntity event = requireEvent(eventId);
        access.requireActiveMember(event.groupId, userId);
        LocalDate date = requireDate(occurrenceDate);
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        ensureOccurrence(event, rule, date);
        List<Long> audience = content.listEventAudience(eventId);
        if (!isAudience(event, audience, userId)) throw ApiException.forbidden("你不在该日程的接收范围内");
        markReadInternal(event, date, userId);
        GroupEntity group = access.requireGroup(event.groupId);
        return occurrenceView(event, group, groups.findActiveMember(event.groupId, userId), audience, date, userId,
                attachments.viewsForGroupEvent(eventId));
    }

    public EventReadStatusView readStatus(long userId, long eventId, LocalDate occurrenceDate) {
        GroupEventEntity event = requireEvent(eventId);
        GroupMemberEntity viewer = access.requireActiveMember(event.groupId, userId);
        if (!access.isManager(viewer) && !isPublisher(event, userId)) {
            throw ApiException.forbidden("仅群主、管理员或发布人可查看已读情况");
        }
        LocalDate date = requireDate(occurrenceDate);
        ensureOccurrence(event, storedRule(event.recurrence, anchor(event)), date);
        return buildReadStatus(event, date);
    }

    @Transactional
    public EventReadStatusView nudge(long userId, long eventId, LocalDate occurrenceDate) {
        GroupEventEntity event = requireEvent(eventId);
        access.requireActiveMember(event.groupId, userId);
        if (!isPublisher(event, userId)) throw ApiException.forbidden("仅发布人可提醒未读成员");
        LocalDate date = requireDate(occurrenceDate);
        ensureOccurrence(event, storedRule(event.recurrence, anchor(event)), date);
        EventReadStatusView status = buildReadStatus(event, date);
        List<Long> unread = status.members().stream()
                .filter(member -> "active".equals(member.member_status()) && !member.read())
                .map(EventReadMemberView::user_id).toList();
        if (unread.isEmpty()) return status;
        for (Long targetId : unread) content.upsertEventNudge(event.id, date, targetId);
        GroupEntity group = access.requireGroup(event.groupId);
        notifications.notifyUsers(unread, event.groupId, "group_event_nudged", "event", notificationReference(event.id, date),
                "群日程待查看", "「" + decryptGroupName(group) + "」的日程「" + occurrenceTitle(event, date)
                        + "」尚未查看，请及时查看。",
                "event-nudged:" + event.id + ":" + date + ":" + System.currentTimeMillis());
        return buildReadStatus(event, date);
    }

    @Transactional
    public GroupEventView setReminder(long userId, long eventId, EventReminderRequest request) {
        GroupEventEntity event = requireEvent(eventId);
        access.requireActiveMember(event.groupId, userId);
        LocalDate date = requireDate(request.occurrence_date());
        ensureOccurrence(event, storedRule(event.recurrence, anchor(event)), date);
        if (!isAudience(event, content.listEventAudience(eventId), userId)) {
            throw ApiException.forbidden("你不在该日程的接收范围内");
        }
        boolean enabled = request.enabled() == null || request.enabled();
        Integer minutes = request.reminder_minutes();
        if (enabled) {
            if (minutes == null) minutes = event.defaultReminderMinutes;
            if (minutes == null) throw ApiException.unprocessable("请选择提醒时间");
        }
        content.upsertReminder(eventId, date, userId, enabled ? minutes : request.reminder_minutes(), enabled);
        return occurrenceView(event, access.requireGroup(event.groupId),
                groups.findActiveMember(event.groupId, userId), content.listEventAudience(eventId),
                date, userId, attachments.viewsForGroupEvent(eventId));
    }

    private GroupEventView updateSeries(long userId, GroupEventEntity event, GroupEntity group,
                                        GroupEventRequest request) {
        Validated validated = validate(request);
        List<Long> activeMemberIds = access.activeMemberIds(event.groupId);
        String audienceMode = GroupAccess.normalizeAudienceMode(request.audience_mode());
        long publisherId = event.publisherId != null ? event.publisherId : userId;
        List<Long> selected = GroupAccess.selectedRecipientIds(audienceMode, request.member_ids(), event.groupId,
                activeMemberIds, publisherId);
        event.startAt = validated.startAt();
        event.endAt = validated.endAt();
        event.recurrence = validated.recurrenceJson();
        event.defaultReminderMinutes = request.reminder_minutes();
        event.audienceMode = audienceMode;
        event.protectedPayload = codec.encryptEvent(event.groupId, event.id, validated.values());
        content.updateEvent(event);
        content.clearEventExceptions(event.id);
        content.clearEventAudience(event.id);
        if ("selected".equals(audienceMode)) content.addEventAudience(event.id, selected);
        content.invalidateAllReads(event.id);
        content.clearEventNudges(event.id);
        content.clearEventReminders(event.id);
        attachments.replaceGroupEventSeries(userId, event.id, request.attachment_ids());
        notifyVisible(group, audienceMode, selected, publisherId, "group_event_updated", "event", Long.toString(event.id),
                "群日程已更新", "「" + decryptGroupName(group) + "」更新了日程「" + validated.values().title() + "」。",
                "event-updated:" + event.id + ":" + System.currentTimeMillis(), userId);
        return occurrenceView(content.findEvent(event.id), group, groups.findActiveMember(event.groupId, userId),
                selected, anchorDate(event), userId, attachments.viewsForGroupEvent(event.id));
    }

    private GroupEventView updateOccurrence(long userId, GroupEventEntity event, GroupEntity group,
                                            GroupEventRequest request, LocalDate date) {
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        ensureOccurrence(event, rule, date);
        Validated validated = validate(request);
        GroupEventExceptionEntity existing = content.findEventException(event.id, date);
        GroupEventExceptionEntity exception = new GroupEventExceptionEntity();
        exception.groupEventId = event.id;
        exception.occurrenceDate = date;
        exception.cancelled = false;
        exception.startAt = validated.startAt();
        exception.endAt = validated.endAt();
        exception.protectedPayload = codec.encryptEvent(event.groupId, event.id, validated.values());
        exception.attachmentsOverridden = request.attachment_ids() != null
                || (existing != null && Boolean.TRUE.equals(existing.attachmentsOverridden));
        content.upsertEventException(exception);
        if (request.attachment_ids() != null) {
            attachments.bindToGroupEventOccurrence(userId, event.id, date, request.attachment_ids());
        }
        content.invalidateOccurrenceReads(event.id, date);
        content.deleteEventNudges(event.id, date);
        notifyVisible(group, event.audienceMode, content.listEventAudience(event.id), event.publisherId, "group_event_updated",
                "event", notificationReference(event.id, date), "群日程已更新",
                "「" + decryptGroupName(group) + "」更新了 " + date + " 的日程。",
                "event-occurrence-updated:" + event.id + ":" + date + ":" + System.currentTimeMillis(), userId);
        return occurrenceView(event, group, groups.findActiveMember(event.groupId, userId),
                content.listEventAudience(event.id), date, userId, attachments.viewsForGroupEvent(event.id));
    }

    private GroupEventView updateFollowing(long userId, GroupEventEntity event, GroupEntity group,
                                           GroupEventRequest request, LocalDate date) {
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        ensureOccurrence(event, rule, date);
        if (date.equals(anchorDate(event))) return updateSeries(userId, event, group, request);
        RecurrenceRule before = endBefore(rule, anchor(event), date);
        event.recurrence = RecurrenceRule.toStoredJson(json, before, anchor(event));
        content.updateEvent(event);
        content.deleteEventExceptionsFrom(event.id, date);
        content.invalidateReadsFrom(event.id, date);
        content.deleteRemindersFrom(event.id, date);
        content.deleteEventNudgesFrom(event.id, date);

        Validated validated = validate(request);
        RecurrenceRule requestedRule = validated.rule();
        RecurrenceRule newRule = requestedRule == null ? null
                : requestedRule.equals(rule) ? remainingRule(rule, anchor(event), date) : requestedRule;
        String newRecurrence = RecurrenceRule.toStoredJson(json, newRule, validated.anchor());
        long newId = content.nextEventId();
        GroupEventEntity next = new GroupEventEntity();
        next.id = newId;
        next.groupId = event.groupId;
        long publisherId = event.publisherId != null ? event.publisherId : userId;
        next.publisherId = publisherId;
        next.startAt = validated.startAt();
        next.endAt = validated.endAt();
        next.recurrence = newRecurrence;
        next.defaultReminderMinutes = request.reminder_minutes();
        next.audienceMode = GroupAccess.normalizeAudienceMode(request.audience_mode());
        next.protectedPayload = codec.encryptEvent(event.groupId, newId, validated.values());
        content.insertEvent(next);
        List<Long> activeMemberIds = access.activeMemberIds(event.groupId);
        List<Long> selected = GroupAccess.selectedRecipientIds(next.audienceMode, request.member_ids(), event.groupId,
                activeMemberIds, publisherId);
        if ("selected".equals(next.audienceMode)) content.addEventAudience(newId, selected);
        attachments.bindFollowingGroupEvent(userId, event.id, newId, request.attachment_ids());
        attachments.clearGroupEventOccurrenceLinksFrom(event.id, date);
        notifyVisible(group, next.audienceMode, selected, publisherId, "group_event_updated", "event", Long.toString(newId),
                "群日程已更新", "「" + decryptGroupName(group) + "」更新了日程「" + validated.values().title() + "」。",
                "event-following-updated:" + newId + ":" + System.currentTimeMillis(), userId);
        GroupEventEntity created = content.findEvent(newId);
        return occurrenceView(created, group, groups.findActiveMember(event.groupId, userId),
                selected, anchorDate(created), userId, attachments.viewsForGroupEvent(newId));
    }

    private DeleteResponse deleteSeries(long userId, GroupEventEntity event, LocalDate ignored) {
        GroupEntity group = access.requireGroup(event.groupId);
        List<Long> audience = content.listEventAudience(event.id);
        notifyVisible(group, event.audienceMode, audience, event.publisherId, "group_event_deleted", "event", Long.toString(event.id),
                "群日程已删除", "「" + decryptGroupName(group) + "」删除了一项群日程。",
                "event-deleted:" + event.id + ":" + System.currentTimeMillis(), userId);
        attachments.queueForGroupEvent(event.id);
        content.clearEventNudges(event.id);
        if (content.deleteEvent(event.id) == 0) throw ApiException.notFound("群日程不存在");
        return new DeleteResponse(true);
    }

    private Validated validate(GroupEventRequest request) {
        String title = request.title() == null ? "" : request.title().trim();
        if (title.isEmpty() || title.length() > 200) throw ApiException.unprocessable("日程标题不能为空且不超过 200 个字符");
        GroupAccess.validateTimeRange(request.start_at(), request.end_at());
        String place = GroupAccess.trimToNull(request.place_name());
        String address = GroupAccess.trimToNull(request.address());
        GroupAccess.validatePlace(place, request.latitude(), request.longitude());
        OffsetDateTime anchor = request.start_at() != null ? request.start_at() : request.end_at();
        RecurrenceRule rule = RecurrenceRule.parse(request.recurrence(), anchor);
        String recurrence = RecurrenceRule.toStoredJson(json, rule, anchor);
        return new Validated(title, request.notes(), place, address, request.latitude(), request.longitude(),
                request.start_at(), request.end_at(), anchor, rule, recurrence);
    }

    private List<GroupEventView> expand(GroupEventEntity event, GroupEntity group, GroupMemberEntity viewer,
                                        List<Long> audience, OffsetDateTime rangeStart, OffsetDateTime rangeEnd,
                                        long userId, AttachmentViews.GroupEventAttachmentSet attachmentSet) {
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        Map<LocalDate, GroupEventExceptionEntity> exceptions = new LinkedHashMap<>();
        for (GroupEventExceptionEntity exception : content.listEventExceptions(event.id)) {
            exceptions.put(exception.occurrenceDate, exception);
        }
        GroupPayloadCodec.GroupEventValues seriesValues = codec.decryptEvent(event.groupId, event.id,
                event.protectedPayload);
        boolean manager = access.isManager(viewer);
        boolean publisher = isPublisher(event, userId);
        boolean inAudience = isAudience(event, audience, viewer);
        Set<LocalDate> dates = new LinkedHashSet<>();
        LocalDate anchorDate = anchorDate(event);
        LocalDate first = rangeStart.toLocalDate().minusDays(1);
        LocalDate last = rangeEnd.toLocalDate().plusDays(1);
        if (rule == null) {
            dates.add(anchorDate);
        } else if (!anchorDate.isAfter(last)) {
            LocalDate cursor = anchorDate.isBefore(first) ? first : anchorDate;
            while (!cursor.isAfter(last)) {
                if (OccurrenceCalculator.isOccurrence(anchor(event), rule, cursor)) dates.add(cursor);
                cursor = cursor.plusDays(1);
            }
        }
        Map<LocalDate, GroupEventReminderEntity> reminders = new LinkedHashMap<>();
        for (GroupEventReminderEntity reminder : content.listRemindersForUser(event.id, userId)) {
            reminders.put(reminder.occurrenceDate, reminder);
        }
        List<GroupEventView> result = new ArrayList<>();
        for (LocalDate date : dates) {
            GroupEventExceptionEntity exception = exceptions.get(date);
            if (exception != null && Boolean.TRUE.equals(exception.cancelled)) continue;
            OccurrenceTimes times = occurrenceTimes(event, anchorDate, date, exception);
            if (times == null || !overlaps(times.startAt(), times.endAt(), rangeStart, rangeEnd)) continue;
            GroupPayloadCodec.GroupEventValues values = exception != null && exception.protectedPayload != null
                    ? codec.decryptEvent(event.groupId, event.id, exception.protectedPayload) : seriesValues;
            GroupEventReadEntity currentRead = content.findCurrentRead(event.id, date, userId);
            GroupEventReminderEntity reminder = reminders.get(date);
            boolean reminderEnabled = reminderEnabled(event, reminder);
            Integer reminderMinutes = reminder == null ? event.defaultReminderMinutes : reminder.reminderMinutes;
            List<AttachmentView> attachmentViews = attachmentSet.forOccurrence(date,
                    exception != null && Boolean.TRUE.equals(exception.attachmentsOverridden));
            result.add(new GroupEventView(event.id, event.groupId, decryptGroupName(group), manager, inAudience,
                    event.publisherId, values.title(), times.startAt(), times.endAt(), values.notes(),
                    values.placeName(), values.address(), values.latitude(), values.longitude(),
                    cleanRecurrence(event.recurrence), date, rule != null, event.defaultReminderMinutes,
                    reminderMinutes, reminderEnabled, event.audienceMode,
                    (manager || publisher) && "selected".equals(event.audienceMode) ? audience : null,
                    attachmentViews, currentRead != null));
        }
        return result;
    }

    private GroupEventView occurrenceView(GroupEventEntity event, GroupEntity group, GroupMemberEntity viewer,
                                          List<Long> audience, LocalDate date, long userId,
                                          AttachmentViews.GroupEventAttachmentSet attachmentSet) {
        RecurrenceRule rule = storedRule(event.recurrence, anchor(event));
        ensureOccurrence(event, rule, date);
        GroupEventExceptionEntity exception = content.findEventException(event.id, date);
        if (exception != null && Boolean.TRUE.equals(exception.cancelled)) return null;
        OccurrenceTimes times = occurrenceTimes(event, anchorDate(event), date, exception);
        if (times == null) return null;
        GroupPayloadCodec.GroupEventValues values = exception != null && exception.protectedPayload != null
                ? codec.decryptEvent(event.groupId, event.id, exception.protectedPayload)
                : codec.decryptEvent(event.groupId, event.id, event.protectedPayload);
        boolean manager = access.isManager(viewer);
        boolean publisher = isPublisher(event, userId);
        boolean inAudience = isAudience(event, audience, viewer);
        List<Long> audienceIds = (manager || publisher) && "selected".equals(event.audienceMode) ? audience : null;
        GroupEventReminderEntity reminder = content.findReminder(event.id, date, userId);
        boolean reminderEnabled = reminderEnabled(event, reminder);
        Integer reminderMinutes = reminder == null ? event.defaultReminderMinutes : reminder.reminderMinutes;
        List<AttachmentView> attachmentViews = attachmentSet.forOccurrence(date,
                exception != null && Boolean.TRUE.equals(exception.attachmentsOverridden));
        return new GroupEventView(event.id, event.groupId, decryptGroupName(group), manager, inAudience,
                event.publisherId,
                values.title(), times.startAt(), times.endAt(), values.notes(), values.placeName(), values.address(),
                values.latitude(), values.longitude(), cleanRecurrence(event.recurrence), date, rule != null,
                event.defaultReminderMinutes, reminderMinutes, reminderEnabled, event.audienceMode, audienceIds,
                attachmentViews, content.findCurrentRead(event.id, date, userId) != null);
    }

    private OccurrenceTimes occurrenceTimes(GroupEventEntity event, LocalDate anchorDate, LocalDate date,
                                            GroupEventExceptionEntity exception) {
        ZoneOffset offset = storedOffset(event);
        if (exception != null && !Boolean.TRUE.equals(exception.cancelled)) {
            if (exception.startAt != null || exception.endAt != null) {
                return new OccurrenceTimes(withOffset(exception.startAt, offset), withOffset(exception.endAt, offset));
            }
        }
        long delta = ChronoUnit.DAYS.between(anchorDate, date);
        OffsetDateTime baseStart = withOffset(event.startAt, offset);
        OffsetDateTime baseEnd = withOffset(event.endAt, offset);
        OffsetDateTime start = baseStart == null ? null : baseStart.plusDays(delta);
        OffsetDateTime end = baseEnd == null ? null : baseEnd.plusDays(delta);
        return new OccurrenceTimes(start, end);
    }

    private void markReadInternal(GroupEventEntity event, LocalDate date, long userId) {
        if (content.findCurrentRead(event.id, date, userId) == null) {
            content.insertRead(event.id, date, userId);
        }
        notifications.markReferenceRead(userId, "event", notificationReference(event.id, date));
        notifications.markReferenceRead(userId, "event", Long.toString(event.id));
    }

    private void ensureOccurrence(GroupEventEntity event, RecurrenceRule rule, LocalDate date) {
        if (date == null) throw ApiException.unprocessable("请提供日程发生日期");
        LocalDate anchorDate = anchorDate(event);
        if (rule == null) {
            if (!date.equals(anchorDate)) throw ApiException.notFound("该日期没有日程");
            return;
        }
        if (!OccurrenceCalculator.isOccurrence(anchor(event), rule, date)) {
            throw ApiException.notFound("该日期没有日程");
        }
        GroupEventExceptionEntity exception = content.findEventException(event.id, date);
        if (exception != null && Boolean.TRUE.equals(exception.cancelled)) {
            throw ApiException.notFound("该次日程已取消");
        }
    }

    private EventReadStatusView buildReadStatus(GroupEventEntity event, LocalDate date) {
        List<GroupMemberEntity> memberRows = groups.listAllMembers(event.groupId);
        Map<Long, GroupMemberEntity> members = new HashMap<>();
        for (GroupMemberEntity member : memberRows) members.put(member.userId, member);
        List<Long> audience = content.listEventAudience(event.id);
        LinkedHashSet<Long> activeRecipients = new LinkedHashSet<>();
        for (GroupMemberEntity member : memberRows) {
            if (isAudience(event, audience, member)) activeRecipients.add(member.userId);
        }
        List<GroupEventReadEntity> historyRows = content.listReadHistory(event.id, date);
        Map<Long, List<OffsetDateTime>> history = new LinkedHashMap<>();
        Map<Long, OffsetDateTime> current = new HashMap<>();
        for (GroupEventReadEntity row : historyRows) {
            if (row.readAt == null) continue;
            history.computeIfAbsent(row.userId, key -> new ArrayList<>()).add(row.readAt);
            if (row.invalidatedAt == null) current.put(row.userId, row.readAt);
        }
        Map<Long, OffsetDateTime> reminded = new HashMap<>();
        for (var row : content.listEventNudges(event.id, date)) {
            reminded.put(row.userId(), row.remindedAt());
        }
        LinkedHashSet<Long> displayedRecipients = new LinkedHashSet<>(activeRecipients);
        for (GroupEventReadEntity row : historyRows) {
            if (row.readAt != null) displayedRecipients.add(row.userId);
        }
        displayedRecipients.addAll(reminded.keySet());
        Map<Long, UserPublicEntity> users = usersByIds(List.copyOf(displayedRecipients));
        List<EventReadMemberView> membersView = displayedRecipients.stream().map(id -> {
            UserPublicEntity user = users.get(id);
            GroupMemberEntity membership = members.get(id);
            OffsetDateTime readAt = current.get(id);
            return new EventReadMemberView(id, user == null ? null : user.chronoflowNumber,
                    access.displayName(user), access.avatarUrl(user == null ? null : user.avatarKey),
                    membership == null ? null : membership.status, readAt != null, readAt,
                    reminded.get(id), List.copyOf(history.getOrDefault(id, List.of())));
        }).toList();
        int readCount = (int) activeRecipients.stream().filter(current::containsKey).count();
        return new EventReadStatusView(event.id, date, readCount,
                Math.max(0, activeRecipients.size() - readCount), membersView);
    }

    private boolean isAudience(GroupEventEntity event, List<Long> audienceIds, GroupMemberEntity viewer) {
        if (viewer == null || !"active".equals(viewer.status) || isPublisher(event, viewer.userId)) return false;
        return "all".equals(event.audienceMode) || audienceIds.contains(viewer.userId);
    }

    private boolean isAudience(GroupEventEntity event, List<Long> audienceIds, long userId) {
        return isAudience(event, audienceIds, groups.findActiveMember(event.groupId, userId));
    }

    private static boolean isPublisher(GroupEventEntity event, long userId) {
        return event.publisherId != null && event.publisherId == userId;
    }

    private static boolean reminderEnabled(GroupEventEntity event, GroupEventReminderEntity reminder) {
        if (reminder == null) return event.defaultReminderMinutes != null;
        return !Boolean.FALSE.equals(reminder.enabled) && reminder.reminderMinutes != null;
    }

    private static String notificationReference(long eventId, LocalDate date) {
        return date == null ? Long.toString(eventId) : eventId + ":" + date;
    }

    private String occurrenceTitle(GroupEventEntity event, LocalDate date) {
        GroupEventExceptionEntity exception = content.findEventException(event.id, date);
        String payload = exception != null && exception.protectedPayload != null
                ? exception.protectedPayload : event.protectedPayload;
        return codec.decryptEvent(event.groupId, event.id, payload).title();
    }

    private void notifyVisible(GroupEntity group, String audienceMode, List<Long> selected, Long publisherId,
                               String kind, String referenceType, String referenceId,
                               String title, String body, String dedupeSeed, long actorId) {
        notifyVisible(group.id, audienceMode, selected, publisherId, kind, referenceType, referenceId,
                title, body, dedupeSeed, actorId);
    }

    private void notifyVisible(long groupId, String audienceMode, List<Long> selected, Long publisherId,
                               String kind, String referenceType, String referenceId,
                               String title, String body, String dedupeSeed, long actorId) {
        LinkedHashSet<Long> recipients = new LinkedHashSet<>();
        for (GroupMemberEntity member : access.activeMembers(groupId)) {
            if (member.userId == actorId) continue;
            if (publisherId != null && member.userId.equals(publisherId)) continue;
            if ("all".equals(audienceMode) || (selected != null && selected.contains(member.userId))) {
                recipients.add(member.userId);
            }
        }
        notifications.notifyUsers(recipients, groupId, kind, referenceType, referenceId, title, body, dedupeSeed);
    }

    private GroupEventEntity requireEvent(long eventId) {
        GroupEventEntity event = content.findEvent(eventId);
        if (event == null) throw ApiException.notFound("群日程不存在");
        return event;
    }

    private String decryptGroupName(GroupEntity group) {
        return codec.decryptGroup(group.id, group.protectedPayload).name();
    }

    private Map<Long, UserPublicEntity> usersByIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return Map.of();
        Map<Long, UserPublicEntity> result = new HashMap<>();
        for (UserPublicEntity user : groups.findUsersByIds(ids)) result.put(user.id, user);
        return result;
    }

    private static String normalizeScope(String value) {
        String scope = value == null || value.isBlank() ? "series" : value.trim().toLowerCase(Locale.ROOT);
        if (!SCOPES.contains(scope)) throw ApiException.unprocessable("修改范围只能是 occurrence、following 或 series");
        return scope;
    }

    private static LocalDate requireDate(LocalDate date) {
        if (date == null) throw ApiException.unprocessable("请提供 occurrence_date");
        return date;
    }

    private OffsetDateTime anchor(GroupEventEntity event) {
        OffsetDateTime value = event.startAt != null ? event.startAt : event.endAt;
        if (value == null) return null;
        ZoneOffset offset = storedOffset(event);
        return offset == null ? value : value.toInstant().atOffset(offset);
    }

    private LocalDate anchorDate(GroupEventEntity event) {
        OffsetDateTime value = anchor(event);
        return value == null ? null : value.toLocalDate();
    }

    private ZoneOffset storedOffset(GroupEventEntity event) {
        return RecurrenceRule.anchorOffset(parseJson(event.recurrence));
    }

    private static OffsetDateTime withOffset(OffsetDateTime value, ZoneOffset offset) {
        if (value == null || offset == null) return value;
        return value.toInstant().atOffset(offset);
    }

    private JsonNode parseJson(String value) {
        if (value == null) return null;
        try {
            return json.readValue(value, JsonNode.class);
        } catch (Exception exception) {
            throw new IllegalStateException("Invalid group event recurrence JSON", exception);
        }
    }

    private RecurrenceRule storedRule(String stored, OffsetDateTime anchor) {
        JsonNode node = parseJson(stored);
        if (node == null) return null;
        try {
            return RecurrenceRule.parseStored(node, anchor);
        } catch (Exception exception) {
            return null;
        }
    }

    private JsonNode cleanRecurrence(String stored) {
        return RecurrenceRule.withoutAnchorOffset(parseJson(stored));
    }

    private static RecurrenceRule endBefore(RecurrenceRule rule, OffsetDateTime anchor, LocalDate date) {
        LocalDate anchorDate = anchor.toLocalDate();
        if (!date.isAfter(anchorDate)) throw ApiException.unprocessable("不能截断到首次发生日期之前");
        if ("date".equals(rule.endType())) {
            LocalDate end = date.minusDays(1);
            if (end.isBefore(anchorDate)) throw ApiException.unprocessable("该系列没有更早的日程");
            return new RecurrenceRule(rule.interval(), rule.unit(), "date", end, null);
        }
        RecurrenceRule limited = new RecurrenceRule(rule.interval(), rule.unit(), "date", date.minusDays(1), null);
        int count = 0;
        for (LocalDate cursor = anchorDate; !cursor.isAfter(date.minusDays(1)); cursor = cursor.plusDays(1)) {
            if (OccurrenceCalculator.isOccurrence(anchor, limited, cursor)) count += 1;
        }
        if (count < 1) throw ApiException.unprocessable("该系列没有更早的日程");
        return new RecurrenceRule(rule.interval(), rule.unit(), "count", null, count);
    }

    private static RecurrenceRule remainingRule(RecurrenceRule rule, OffsetDateTime anchor, LocalDate date) {
        if ("date".equals(rule.endType())) {
            return new RecurrenceRule(rule.interval(), rule.unit(), "date", rule.endDate(), null);
        }
        int before = endBefore(rule, anchor, date).count();
        int remaining = Math.max(1, rule.count() - before);
        return new RecurrenceRule(rule.interval(), rule.unit(), "count", null, remaining);
    }

    private static boolean overlaps(OffsetDateTime start, OffsetDateTime end,
                                    OffsetDateTime rangeStart, OffsetDateTime rangeEnd) {
        OffsetDateTime actualStart = start != null ? start : end;
        OffsetDateTime actualEnd = end != null ? end : start;
        if (actualStart == null || actualEnd == null) return false;
        return !actualEnd.isBefore(rangeStart) && actualStart.isBefore(rangeEnd);
    }

    private OffsetDateTime sortTime(GroupEventView view) {
        return view.start_at() != null ? view.start_at() : view.end_at();
    }

    private record Validated(String title, String notes, String placeName, String address,
                             Double latitude, Double longitude, OffsetDateTime startAt, OffsetDateTime endAt,
                             OffsetDateTime anchor, RecurrenceRule rule, String recurrenceJson) {
        GroupPayloadCodec.GroupEventValues values() {
            return new GroupPayloadCodec.GroupEventValues(title, notes, placeName, address, latitude, longitude);
        }
    }

    private record OccurrenceTimes(OffsetDateTime startAt, OffsetDateTime endAt) {}
}
