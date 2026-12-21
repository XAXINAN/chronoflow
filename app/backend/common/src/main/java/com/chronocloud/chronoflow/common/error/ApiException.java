package com.chronocloud.chronoflow.common.error;

import com.chronocloud.chronoflow.common.error.ApiException;

/**
 * Application-level failure. It deliberately carries no HTTP types so services
 * and repositories do not depend on the web layer; {@code ApiErrorHandler}
 * translates it to a response.
 */
public final class ApiException extends RuntimeException {
    public enum Kind {
        BAD_REQUEST, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT, GONE,
        PAYLOAD_TOO_LARGE, UNSUPPORTED_MEDIA_TYPE, UNPROCESSABLE,
        TOO_MANY_REQUESTS, INTERNAL, SERVICE_UNAVAILABLE, BAD_GATEWAY
    }

    private final Kind kind;
    private final String code;

    private ApiException(Kind kind, String code, String detail, Throwable cause) {
        super(detail, cause);
        this.kind = java.util.Objects.requireNonNull(kind);
        this.code = code;
    }

    public Kind kind() { return kind; }
    /** Stable machine-readable code, or null when this failure has no auth/session meaning. */
    public String code() { return code; }
    public String detail() { return getMessage(); }

    public static ApiException badRequest(String detail) { return of(Kind.BAD_REQUEST, detail, null); }
    public static ApiException badRequest(String detail, Throwable cause) { return of(Kind.BAD_REQUEST, detail, cause); }
    public static ApiException unauthorized(String detail) {
        return new ApiException(Kind.UNAUTHORIZED, "unauthenticated", detail, null);
    }
    public static ApiException accountDisabled(String detail) {
        return new ApiException(Kind.FORBIDDEN, "account_disabled", detail, null);
    }
    public static ApiException forbidden(String detail) {
        return new ApiException(Kind.FORBIDDEN, "forbidden", detail, null);
    }
    public static ApiException forbidden(String detail, Throwable cause) {
        return new ApiException(Kind.FORBIDDEN, "forbidden", detail, cause);
    }
    public static ApiException sessionInvalid(String detail) {
        return new ApiException(Kind.UNAUTHORIZED, "session_invalid", detail, null);
    }
    public static ApiException notFound(String detail) { return of(Kind.NOT_FOUND, detail, null); }
    public static ApiException notFound(String detail, Throwable cause) { return of(Kind.NOT_FOUND, detail, cause); }
    public static ApiException conflict(String detail) { return of(Kind.CONFLICT, detail, null); }
    public static ApiException conflict(String detail, Throwable cause) { return of(Kind.CONFLICT, detail, cause); }
    public static ApiException gone(String detail) { return of(Kind.GONE, detail, null); }
    public static ApiException gone(String detail, Throwable cause) { return of(Kind.GONE, detail, cause); }
    public static ApiException payloadTooLarge(String detail) { return of(Kind.PAYLOAD_TOO_LARGE, detail, null); }
    public static ApiException payloadTooLarge(String detail, Throwable cause) { return of(Kind.PAYLOAD_TOO_LARGE, detail, cause); }
    public static ApiException unsupportedMediaType(String detail) { return of(Kind.UNSUPPORTED_MEDIA_TYPE, detail, null); }
    public static ApiException unsupportedMediaType(String detail, Throwable cause) {
        return of(Kind.UNSUPPORTED_MEDIA_TYPE, detail, cause);
    }
    public static ApiException unprocessable(String detail) { return of(Kind.UNPROCESSABLE, detail, null); }
    public static ApiException unprocessable(String detail, Throwable cause) { return of(Kind.UNPROCESSABLE, detail, cause); }
    public static ApiException tooManyRequests(String detail) { return of(Kind.TOO_MANY_REQUESTS, detail, null); }
    public static ApiException tooManyRequests(String detail, Throwable cause) { return of(Kind.TOO_MANY_REQUESTS, detail, cause); }
    public static ApiException internalError(String detail) { return of(Kind.INTERNAL, detail, null); }
    public static ApiException internalError(String detail, Throwable cause) { return of(Kind.INTERNAL, detail, cause); }
    public static ApiException serviceUnavailable(String detail) { return of(Kind.SERVICE_UNAVAILABLE, detail, null); }
    public static ApiException serviceUnavailable(String detail, Throwable cause) {
        return of(Kind.SERVICE_UNAVAILABLE, detail, cause);
    }
    public static ApiException badGateway(String detail) { return of(Kind.BAD_GATEWAY, detail, null); }
    public static ApiException badGateway(String detail, Throwable cause) { return of(Kind.BAD_GATEWAY, detail, cause); }

    public static ApiException of(Kind kind, String detail, Throwable cause) {
        String code = switch (kind) {
            case UNAUTHORIZED -> "unauthenticated";
            case FORBIDDEN -> "forbidden";
            case UNPROCESSABLE -> null;
            default -> null;
        };
        return new ApiException(kind, code, detail, cause);
    }
}
