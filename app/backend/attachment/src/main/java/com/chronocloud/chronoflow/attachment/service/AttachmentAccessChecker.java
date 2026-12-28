package com.chronocloud.chronoflow.attachment.service;

/** Domain hook used by owning modules (for example groups) to authorize attachment reads. */
public interface AttachmentAccessChecker {
    boolean canRead(long userId, long attachmentId);
}
