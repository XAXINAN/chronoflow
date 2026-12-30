package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.attachment.service.AttachmentAccessChecker;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import org.springframework.stereotype.Component;

/** Authorizes attachment reads for active group members who can see the owning item. */
@Component
public class GroupAttachmentAccessChecker implements AttachmentAccessChecker {
    private final GroupMapper mapper;

    public GroupAttachmentAccessChecker(GroupMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public boolean canRead(long userId, long attachmentId) {
        return mapper.canReadGroupAttachment(userId, attachmentId);
    }
}
