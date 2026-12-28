package com.chronocloud.chronoflow.org.mapper;

import com.chronocloud.chronoflow.org.model.GroupEntities.AnnouncementEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.InvitationEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.JoinRequestEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.NotificationEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushDeviceEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushPreferenceEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface GroupMapper {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('groups', 'id'))")
    long nextGroupId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_announcements', 'id'))")
    long nextAnnouncementId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_join_requests', 'id'))")
    long nextJoinRequestId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_invitations', 'id'))")
    long nextInvitationId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_notifications', 'id'))")
    long nextNotificationId();

    @Select("SELECT * FROM groups WHERE id=#{groupId}")
    GroupEntity findGroup(@Param("groupId") long groupId);

    @Select("SELECT * FROM groups WHERE id=#{groupId} FOR UPDATE")
    GroupEntity lockGroup(@Param("groupId") long groupId);

    @Select("SELECT * FROM groups WHERE invite_code=#{code}")
    GroupEntity findGroupByInviteCode(@Param("code") String code);

    @Select("SELECT * FROM groups WHERE invite_code=#{code} FOR UPDATE")
    GroupEntity lockGroupByInviteCode(@Param("code") String code);

    @Insert("""
        INSERT INTO groups(id,owner_id,name,join_mode,invite_code,invite_code_version,avatar_key,
                           protected_payload,created_at,updated_at)
        VALUES (#{id},#{ownerId},'',#{joinMode},#{inviteCode},#{inviteCodeVersion},#{avatarKey},
                #{protectedPayload},now(),now())
        """)
    int insertGroup(GroupEntity group);

    @Update("""
        UPDATE groups SET protected_payload=#{protectedPayload}, join_mode=#{joinMode},
            avatar_key=#{avatarKey,jdbcType=VARCHAR}, updated_at=now()
        WHERE id=#{groupId}
        """)
    int updateGroup(@Param("groupId") long groupId, @Param("protectedPayload") String protectedPayload,
                    @Param("joinMode") String joinMode, @Param("avatarKey") String avatarKey);

    @Update("UPDATE groups SET avatar_key=#{avatarKey,jdbcType=VARCHAR}, updated_at=now() WHERE id=#{groupId}")
    int updateGroupAvatar(@Param("groupId") long groupId, @Param("avatarKey") String avatarKey);

    @Update("UPDATE groups SET invite_code=#{code}, invite_code_version=#{version}, updated_at=now() WHERE id=#{groupId}")
    int resetInviteCode(@Param("groupId") long groupId, @Param("code") String code, @Param("version") int version);

    @Update("UPDATE groups SET owner_id=#{ownerId}, updated_at=now() WHERE id=#{groupId}")
    int updateOwner(@Param("groupId") long groupId, @Param("ownerId") long ownerId);

    @Delete("DELETE FROM groups WHERE id=#{groupId}")
    int deleteGroup(@Param("groupId") long groupId);

    @Select("""
        SELECT g.* FROM groups g
        JOIN group_members m ON m.group_id=g.id
        WHERE m.user_id=#{userId} AND m.status='active'
        ORDER BY m.joined_at DESC, g.id DESC
        LIMIT #{limit} OFFSET #{offset}
        """)
    List<GroupEntity> listGroupsForUser(@Param("userId") long userId, @Param("limit") int limit,
                                        @Param("offset") int offset);

    @Select("SELECT count(*) FROM group_members WHERE user_id=#{userId} AND status='active'")
    long countGroupsForUser(@Param("userId") long userId);

    @Select("SELECT * FROM group_members WHERE group_id=#{groupId} AND user_id=#{userId}")
    GroupMemberEntity findMember(@Param("groupId") long groupId, @Param("userId") long userId);

    @Select("SELECT * FROM group_members WHERE group_id=#{groupId} AND user_id=#{userId} AND status='active'")
    GroupMemberEntity findActiveMember(@Param("groupId") long groupId, @Param("userId") long userId);

    @Select("SELECT * FROM group_members WHERE group_id=#{groupId} AND user_id=#{userId} FOR UPDATE")
    GroupMemberEntity lockMember(@Param("groupId") long groupId, @Param("userId") long userId);

    @Select("SELECT * FROM group_members WHERE group_id=#{groupId} AND status='active' ORDER BY joined_at, user_id")
    List<GroupMemberEntity> listActiveMembers(@Param("groupId") long groupId);

    @Select("SELECT * FROM group_members WHERE group_id=#{groupId} ORDER BY (status='active') DESC, joined_at, user_id")
    List<GroupMemberEntity> listAllMembers(@Param("groupId") long groupId);

    @Select("SELECT count(*) FROM group_members WHERE group_id=#{groupId} AND status='active'")
    int countActiveMembers(@Param("groupId") long groupId);

    @Select("SELECT count(*) FROM group_members WHERE group_id=#{groupId} AND status='active' AND role IN ('owner','admin')")
    int countActiveAdmins(@Param("groupId") long groupId);

    @Insert("""
        INSERT INTO group_members(group_id,user_id,role,status,joined_at,ever_removed,updated_at)
        VALUES (#{groupId},#{userId},#{role},'active',now(),false,now())
        ON CONFLICT (group_id,user_id) DO UPDATE SET
            role=EXCLUDED.role,
            status='active',
            joined_at=CASE WHEN group_members.status='active' THEN group_members.joined_at ELSE now() END,
            left_at=NULL,
            removed_at=NULL,
            updated_at=now()
        """)
    int activateMember(@Param("groupId") long groupId, @Param("userId") long userId,
                       @Param("role") String role);

    @Update("UPDATE group_members SET role=#{role}, updated_at=now() WHERE group_id=#{groupId} AND user_id=#{userId} AND status='active'")
    int setRole(@Param("groupId") long groupId, @Param("userId") long userId, @Param("role") String role);

    @Update("""
        UPDATE group_members SET status='removed', role='member', removed_at=now(),
            ever_removed=true, updated_at=now()
        WHERE group_id=#{groupId} AND user_id=#{userId} AND status='active'
        """)
    int removeMember(@Param("groupId") long groupId, @Param("userId") long userId);

    @Update("""
        UPDATE group_members SET status='left', role='member', left_at=now(), updated_at=now()
        WHERE group_id=#{groupId} AND user_id=#{userId} AND status='active'
        """)
    int leaveMember(@Param("groupId") long groupId, @Param("userId") long userId);

    @Select("SELECT * FROM group_join_requests WHERE group_id=#{groupId} AND user_id=#{userId} AND status='pending'")
    JoinRequestEntity findPendingJoinRequest(@Param("groupId") long groupId, @Param("userId") long userId);

    @Select("SELECT * FROM group_join_requests WHERE id=#{id} FOR UPDATE")
    JoinRequestEntity lockJoinRequest(@Param("id") long id);

    @Insert("""
        INSERT INTO group_join_requests(id,group_id,user_id,source,status,created_at)
        VALUES (#{id},#{groupId},#{userId},#{source},'pending',now())
        """)
    int insertJoinRequest(JoinRequestEntity request);

    @Select("""
        <script>
        SELECT * FROM group_join_requests WHERE group_id=#{groupId}
        <if test="status != null"> AND status=#{status}</if>
        ORDER BY created_at DESC, id DESC LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<JoinRequestEntity> listJoinRequests(@Param("groupId") long groupId, @Param("status") String status,
                                             @Param("limit") int limit, @Param("offset") int offset);

    @Select("""
        <script>
        SELECT count(*) FROM group_join_requests WHERE group_id=#{groupId}
        <if test="status != null"> AND status=#{status}</if>
        </script>
        """)
    long countJoinRequests(@Param("groupId") long groupId, @Param("status") String status);

    @Update("""
        UPDATE group_join_requests SET status=#{status}, reviewed_by=#{reviewedBy}, reviewed_at=now()
        WHERE id=#{id} AND status='pending'
        """)
    int decideJoinRequest(@Param("id") long id, @Param("status") String status,
                          @Param("reviewedBy") long reviewedBy);

    @Select("SELECT * FROM group_invitations WHERE group_id=#{groupId} AND invitee_id=#{inviteeId} AND status='pending'")
    InvitationEntity findPendingInvitation(@Param("groupId") long groupId, @Param("inviteeId") long inviteeId);

    @Select("SELECT * FROM group_invitations WHERE id=#{id} FOR UPDATE")
    InvitationEntity lockInvitation(@Param("id") long id);

    @Insert("""
        INSERT INTO group_invitations(id,group_id,inviter_id,invitee_id,status,created_at)
        VALUES (#{id},#{groupId},#{inviterId},#{inviteeId},'pending',now())
        """)
    int insertInvitation(InvitationEntity invitation);

    @Select("SELECT * FROM group_invitations WHERE invitee_id=#{userId} AND status='pending' ORDER BY created_at DESC, id DESC LIMIT #{limit} OFFSET #{offset}")
    List<InvitationEntity> listPendingInvitations(@Param("userId") long userId,
                                                  @Param("limit") int limit, @Param("offset") int offset);

    @Select("SELECT count(*) FROM group_invitations WHERE invitee_id=#{userId} AND status='pending'")
    long countPendingInvitations(@Param("userId") long userId);

    @Update("UPDATE group_invitations SET status=#{status}, responded_at=now() WHERE id=#{id} AND status='pending'")
    int respondInvitation(@Param("id") long id, @Param("status") String status);

    @Insert("""
        INSERT INTO group_announcements(id,group_id,author_id,protected_payload,created_at,updated_at)
        VALUES (#{id},#{groupId},#{authorId},#{protectedPayload},now(),now())
        """)
    int insertAnnouncement(AnnouncementEntity announcement);

    @Select("SELECT * FROM group_announcements WHERE id=#{id} AND group_id=#{groupId} AND deleted_at IS NULL")
    AnnouncementEntity findAnnouncement(@Param("groupId") long groupId, @Param("id") long id);

    @Select("SELECT * FROM group_announcements WHERE group_id=#{groupId} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT #{limit} OFFSET #{offset}")
    List<AnnouncementEntity> listAnnouncements(@Param("groupId") long groupId,
                                               @Param("limit") int limit, @Param("offset") int offset);

    @Select("SELECT count(*) FROM group_announcements WHERE group_id=#{groupId} AND deleted_at IS NULL")
    long countAnnouncements(@Param("groupId") long groupId);

    @Select("SELECT * FROM group_announcements WHERE group_id=#{groupId} AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1")
    AnnouncementEntity latestAnnouncement(@Param("groupId") long groupId);

    @Update("UPDATE group_announcements SET protected_payload=#{payload}, updated_at=now() WHERE id=#{id} AND group_id=#{groupId} AND deleted_at IS NULL")
    int updateAnnouncement(@Param("groupId") long groupId, @Param("id") long id, @Param("payload") String payload);

    @Update("UPDATE group_announcements SET deleted_at=now() WHERE id=#{id} AND group_id=#{groupId} AND deleted_at IS NULL")
    int deleteAnnouncement(@Param("groupId") long groupId, @Param("id") long id);

    @Insert("""
        INSERT INTO group_notifications(id,user_id,group_id,kind,reference_type,reference_id,dedupe_key,
                                        protected_payload,created_at)
        VALUES (#{id},#{userId},#{groupId,jdbcType=BIGINT},#{kind},#{referenceType,jdbcType=VARCHAR},
                #{referenceId,jdbcType=VARCHAR},#{dedupeKey},#{protectedPayload},now())
        ON CONFLICT (user_id, dedupe_key) DO NOTHING
        """)
    int insertNotification(NotificationEntity notification);

    @Select("""
        <script>
        SELECT * FROM group_notifications WHERE user_id=#{userId}
        <if test="unreadOnly"> AND read_at IS NULL</if>
        ORDER BY created_at DESC, id DESC LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<NotificationEntity> listNotifications(@Param("userId") long userId, @Param("unreadOnly") boolean unreadOnly,
                                               @Param("limit") int limit, @Param("offset") int offset);

    @Select("""
        <script>
        SELECT count(*) FROM group_notifications WHERE user_id=#{userId}
        <if test="unreadOnly"> AND read_at IS NULL</if>
        </script>
        """)
    long countNotifications(@Param("userId") long userId, @Param("unreadOnly") boolean unreadOnly);

    @Update("UPDATE group_notifications SET read_at=now() WHERE id=#{id} AND user_id=#{userId} AND read_at IS NULL")
    int markNotificationRead(@Param("id") long id, @Param("userId") long userId);

    @Update("UPDATE group_notifications SET read_at=now() WHERE user_id=#{userId} AND read_at IS NULL")
    int markAllNotificationsRead(@Param("userId") long userId);

    @Update("""
        UPDATE group_notifications SET read_at=now()
        WHERE user_id=#{userId} AND reference_type=#{referenceType} AND reference_id=#{referenceId}
          AND read_at IS NULL
        """)
    int markNotificationsReadByReference(@Param("userId") long userId,
                                         @Param("referenceType") String referenceType,
                                         @Param("referenceId") String referenceId);

    @Select("SELECT * FROM group_push_preferences WHERE group_id=#{groupId} AND user_id=#{userId}")
    PushPreferenceEntity findPushPreference(@Param("groupId") long groupId, @Param("userId") long userId);

    @Insert("""
        INSERT INTO group_push_preferences(group_id,user_id,push_enabled,updated_at)
        VALUES (#{groupId},#{userId},#{enabled},now())
        ON CONFLICT (group_id,user_id) DO UPDATE SET push_enabled=EXCLUDED.push_enabled, updated_at=now()
        """)
    int upsertPushPreference(@Param("groupId") long groupId, @Param("userId") long userId,
                             @Param("enabled") boolean enabled);

    @Insert("""
        INSERT INTO push_devices(user_id,platform,device_token,token_hash,created_at,updated_at)
        VALUES (#{userId},#{platform},#{deviceToken},#{tokenHash},now(),now())
        ON CONFLICT (token_hash) DO UPDATE SET
            user_id=EXCLUDED.user_id,
            platform=EXCLUDED.platform,
            device_token=EXCLUDED.device_token,
            updated_at=now()
        """)
    int upsertPushDevice(PushDeviceEntity device);

    @Delete("DELETE FROM push_devices WHERE user_id=#{userId} AND token_hash=#{tokenHash}")
    int deletePushDevice(@Param("userId") long userId, @Param("tokenHash") String tokenHash);

    @Delete("DELETE FROM push_devices WHERE token_hash=#{tokenHash}")
    int deletePushDeviceByTokenHash(@Param("tokenHash") String tokenHash);

    @Select("SELECT * FROM push_devices WHERE user_id=#{userId} ORDER BY updated_at DESC, id DESC")
    List<PushDeviceEntity> listPushDevices(@Param("userId") long userId);

    @Select("SELECT id,chronoflow_number,nickname,avatar_key FROM users WHERE id=#{userId}")
    UserPublicEntity findUser(@Param("userId") long userId);

    @Select("SELECT id,chronoflow_number,nickname,avatar_key FROM users WHERE chronoflow_number=#{number} AND disabled=false")
    UserPublicEntity findUserByNumber(@Param("number") String number);

    @Select("""
        <script>
        SELECT id,chronoflow_number,nickname,avatar_key FROM users WHERE id IN
        <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
        </script>
        """)
    List<UserPublicEntity> findUsersByIds(@Param("ids") List<Long> ids);

    @Select("""
        SELECT EXISTS (
            SELECT 1 FROM attachments a
            WHERE a.id = #{attachmentId} AND (
                EXISTS (
                    SELECT 1 FROM group_event_attachments link
                    JOIN group_events ge ON ge.id = link.group_event_id
                    WHERE link.attachment_id = a.id AND EXISTS (
                        SELECT 1 FROM group_members gm
                        WHERE gm.group_id = ge.group_id AND gm.user_id = #{userId} AND gm.status = 'active'
                          AND (gm.role IN ('owner','admin') OR ge.publisher_id = #{userId}
                               OR ge.audience_mode = 'all' OR EXISTS (
                              SELECT 1 FROM group_event_audience ga
                              WHERE ga.group_event_id = ge.id AND ga.user_id = #{userId}
                          ))
                      ))
                )
                OR EXISTS (
                    SELECT 1 FROM group_todos gt
                    WHERE gt.id = a.group_todo_id AND EXISTS (
                        SELECT 1 FROM group_members gm
                        WHERE gm.group_id = gt.group_id AND gm.user_id = #{userId} AND gm.status = 'active'
                          AND (gm.role IN ('owner','admin') OR gt.publisher_id = #{userId}
                               OR gt.audience_mode = 'all' OR EXISTS (
                              SELECT 1 FROM group_todo_audience ta
                              WHERE ta.group_todo_id = gt.id AND ta.user_id = #{userId}
                          ))
                      ))
                )
            )
        )
        """)
    boolean canReadGroupAttachment(@Param("userId") long userId, @Param("attachmentId") long attachmentId);
}
