package com.chronocloud.chronoflow.attachment.controller;

import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.CompleteRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.UploadRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentResponses.ReadUrlResponse;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.attachment.service.AttachmentUploadService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.model.UploadTicketResponse;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
public class AttachmentController {
    private final AttachmentService service;
    private final AttachmentUploadService uploads;

    public AttachmentController(AttachmentService service, AttachmentUploadService uploads) {
        this.service = service;
        this.uploads = uploads;
    }

    @PostMapping("/attachments/upload-url")
    public UploadTicketResponse uploadUrl(@Valid @RequestBody UploadRequest body) {
        return uploads.startUpload(userId(), body);
    }

    @PostMapping("/attachments/complete")
    public AttachmentView complete(@Valid @RequestBody CompleteRequest body) {
        return uploads.completeUpload(userId(), body);
    }

    @DeleteMapping("/attachments/{attachmentId}")
    public DeleteResponse delete(@PathVariable long attachmentId) {
        return service.deleteUnbound(userId(), attachmentId);
    }

    @GetMapping("/attachments/{attachmentId}/url")
    public ReadUrlResponse readUrl(@PathVariable long attachmentId) {
        return service.readUrl(userId(), attachmentId);
    }

    @GetMapping("/attachments/preview/{attachmentId}")
    public ResponseEntity<StreamingResponseBody> preview(@PathVariable long attachmentId,
            @RequestParam String token) {
        var target = service.preview(attachmentId, token);
        StreamingResponseBody body = output -> service.writePreview(target, output);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(target.contentType()))
                .contentLength(target.sizeBytes())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore())
                .body(body);
    }

    private static long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long userId)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return userId;
    }
}
