package com.chronocloud.chronoflow.org.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.model.GroupRequests.AnnouncementRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.CreateGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupAvatarRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.InviteUserRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.JoinGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.MemberRoleRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.PushPreferenceRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TransferOwnerRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.UpdateGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.AnnouncementView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupView;
import com.chronocloud.chronoflow.org.model.GroupResponses.InvitationView;
import com.chronocloud.chronoflow.org.model.GroupResponses.InviteCodeView;
import com.chronocloud.chronoflow.org.model.GroupResponses.JoinRequestView;
import com.chronocloud.chronoflow.org.model.GroupResponses.JoinResultView;
import com.chronocloud.chronoflow.org.model.GroupResponses.MemberView;
import com.chronocloud.chronoflow.org.service.GroupService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/groups")
public class GroupController {
    private final GroupService service;

    public GroupController(GroupService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<List<GroupView>> list(@RequestParam(required = false) Integer limit,
                                                @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<GroupView> page = service.list(userId(), limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping
    public GroupView create(@Valid @RequestBody CreateGroupRequest body) {
        return service.create(userId(), body);
    }

    @GetMapping("/{groupId}")
    public GroupView get(@PathVariable long groupId) {
        return service.get(userId(), groupId);
    }

    @PutMapping("/{groupId}")
    public GroupView update(@PathVariable long groupId, @Valid @RequestBody UpdateGroupRequest body) {
        return service.update(userId(), groupId, body);
    }

    @PutMapping("/{groupId}/avatar")
    public GroupView updateAvatar(@PathVariable long groupId, @Valid @RequestBody GroupAvatarRequest body) {
        return service.updateAvatar(userId(), groupId, body);
    }

    @DeleteMapping("/{groupId}")
    public DeleteResponse dissolve(@PathVariable long groupId) {
        return service.dissolve(userId(), groupId);
    }

    @GetMapping("/{groupId}/invite-code")
    public InviteCodeView inviteCode(@PathVariable long groupId) {
        return service.inviteCode(userId(), groupId);
    }

    @PostMapping("/{groupId}/invite-code/reset")
    public InviteCodeView resetInviteCode(@PathVariable long groupId) {
        return service.resetInviteCode(userId(), groupId);
    }

    @PostMapping("/join")
    public JoinResultView join(@Valid @RequestBody JoinGroupRequest body) {
        return service.joinByCode(userId(), body);
    }

    @PostMapping("/{groupId}/invitations")
    public InvitationView inviteUser(@PathVariable long groupId, @Valid @RequestBody InviteUserRequest body) {
        return service.inviteUser(userId(), groupId, body);
    }

    @GetMapping("/invitations")
    public ResponseEntity<List<InvitationView>> invitations(@RequestParam(required = false) Integer limit,
                                                            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<InvitationView> page = service.listInvitations(userId(), limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/invitations/{invitationId}/accept")
    public JoinResultView acceptInvitation(@PathVariable long invitationId) {
        return service.acceptInvitation(userId(), invitationId);
    }

    @PostMapping("/invitations/{invitationId}/decline")
    public DeleteResponse declineInvitation(@PathVariable long invitationId) {
        service.declineInvitation(userId(), invitationId);
        return new DeleteResponse(true);
    }

    @GetMapping("/{groupId}/join-requests")
    public ResponseEntity<List<JoinRequestView>> joinRequests(@PathVariable long groupId,
                                                              @RequestParam(required = false) String status,
                                                              @RequestParam(required = false) Integer limit,
                                                              @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<JoinRequestView> page = service.listJoinRequests(userId(), groupId, status, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/{groupId}/join-requests/{requestId}/approve")
    public JoinRequestView approveJoinRequest(@PathVariable long groupId, @PathVariable long requestId) {
        return service.approveJoinRequest(userId(), groupId, requestId);
    }

    @PostMapping("/{groupId}/join-requests/{requestId}/reject")
    public JoinRequestView rejectJoinRequest(@PathVariable long groupId, @PathVariable long requestId) {
        return service.rejectJoinRequest(userId(), groupId, requestId);
    }

    @GetMapping("/{groupId}/members")
    public ResponseEntity<List<MemberView>> members(@PathVariable long groupId,
                                                    @RequestParam(defaultValue = "false") boolean include_inactive,
                                                    @RequestParam(required = false) Integer limit,
                                                    @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<MemberView> page = service.listMembers(userId(), groupId, include_inactive, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PutMapping("/{groupId}/members/{targetUserId}/role")
    public MemberView setRole(@PathVariable long groupId, @PathVariable long targetUserId,
                              @Valid @RequestBody MemberRoleRequest body) {
        return service.setMemberRole(userId(), groupId, targetUserId, body);
    }

    @DeleteMapping("/{groupId}/members/{targetUserId}")
    public DeleteResponse removeMember(@PathVariable long groupId, @PathVariable long targetUserId) {
        return service.removeMember(userId(), groupId, targetUserId);
    }

    @PostMapping("/{groupId}/leave")
    public DeleteResponse leave(@PathVariable long groupId) {
        return service.leave(userId(), groupId);
    }

    @PostMapping("/{groupId}/transfer-owner")
    public MemberView transferOwner(@PathVariable long groupId, @Valid @RequestBody TransferOwnerRequest body) {
        return service.transferOwner(userId(), groupId, body);
    }

    @GetMapping("/{groupId}/announcements")
    public ResponseEntity<List<AnnouncementView>> announcements(@PathVariable long groupId,
                                                                @RequestParam(required = false) Integer limit,
                                                                @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<AnnouncementView> page = service.listAnnouncements(userId(), groupId, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/{groupId}/announcements")
    public AnnouncementView createAnnouncement(@PathVariable long groupId,
                                               @Valid @RequestBody AnnouncementRequest body) {
        return service.createAnnouncement(userId(), groupId, body);
    }

    @PutMapping("/{groupId}/announcements/{announcementId}")
    public AnnouncementView updateAnnouncement(@PathVariable long groupId, @PathVariable long announcementId,
                                               @Valid @RequestBody AnnouncementRequest body) {
        return service.updateAnnouncement(userId(), groupId, announcementId, body);
    }

    @DeleteMapping("/{groupId}/announcements/{announcementId}")
    public DeleteResponse deleteAnnouncement(@PathVariable long groupId, @PathVariable long announcementId) {
        return service.deleteAnnouncement(userId(), groupId, announcementId);
    }

    @PutMapping("/{groupId}/push-preference")
    public GroupView setPushPreference(@PathVariable long groupId, @Valid @RequestBody PushPreferenceRequest body) {
        return service.setPushPreference(userId(), groupId, body);
    }

    private static long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long id)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return id;
    }
}
