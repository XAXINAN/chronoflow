package com.chronocloud.chronoflow.attachment.controller;

import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.CompleteRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.UploadRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
public class AttachmentController {
    private final AttachmentService service;

    public AttachmentController(AttachmentService service) { this.service = service; }

    @PostMapping("/attachments/upload-url")
    public Map<String, Object> uploadUrl(@Valid @RequestBody UploadRequest body) {
        return service.startUpload(userId(), body);
    }

    @PostMapping("/attachments/complete")
    public AttachmentView complete(@Valid @RequestBody CompleteRequest body) {
        return service.completeUpload(userId(), body);
    }

    @DeleteMapping("/attachments/{attachmentId}")
    public Map<String, Boolean> delete(@PathVariable long attachmentId) {
        return service.deleteUnbound(userId(), attachmentId);
    }

    @GetMapping("/attachments/{attachmentId}/url")
    public Map<String, Object> readUrl(@PathVariable long attachmentId) {
        return service.readUrl(userId(), attachmentId);
    }

    /**
     * Token-authorized inline preview for PDF/text. This path is excluded from
     * the bearer-token filter so a system browser can open it directly; the
     * short-lived HMAC token is issued by {@code GET /attachments/{id}/url}.
     */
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
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long userId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing bearer token");
        }
        return userId;
    }
}
