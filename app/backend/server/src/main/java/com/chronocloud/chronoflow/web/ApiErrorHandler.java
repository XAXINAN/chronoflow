package com.chronocloud.chronoflow.web;

import com.chronocloud.chronoflow.common.error.ApiException;
import java.util.Map;
import java.util.List;
import java.util.LinkedHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.MissingServletRequestParameterException;

@RestControllerAdvice
public class ApiErrorHandler {
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<Map<String, Object>> api(ApiException exception) {
        if (exception.kind() == ApiException.Kind.UNPROCESSABLE) {
            return invalid("body", "value_error", exception.detail());
        }
        return error(statusFor(exception.kind()), exception.detail(), exception.code());
    }

    /** Fallback for Spring/framework errors that still use ResponseStatusException. */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> status(ResponseStatusException exception) {
        String detail = exception.getReason() == null ? HttpStatus.valueOf(exception.getStatusCode().value()).getReasonPhrase() : exception.getReason();
        if (exception.getStatusCode().value() == HttpStatus.UNPROCESSABLE_ENTITY.value())
            return invalid("body", "value_error", detail);
        int status = exception.getStatusCode().value();
        String code = status == HttpStatus.UNAUTHORIZED.value() ? "unauthenticated"
                : status == HttpStatus.FORBIDDEN.value() ? "forbidden" : null;
        return error(HttpStatus.valueOf(status), detail, code);
    }

    private static HttpStatus statusFor(ApiException.Kind kind) {
        return switch (kind) {
            case BAD_REQUEST -> HttpStatus.BAD_REQUEST;
            case UNAUTHORIZED -> HttpStatus.UNAUTHORIZED;
            case FORBIDDEN -> HttpStatus.FORBIDDEN;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case CONFLICT -> HttpStatus.CONFLICT;
            case GONE -> HttpStatus.GONE;
            case PAYLOAD_TOO_LARGE -> HttpStatus.PAYLOAD_TOO_LARGE;
            case UNSUPPORTED_MEDIA_TYPE -> HttpStatus.UNSUPPORTED_MEDIA_TYPE;
            case UNPROCESSABLE -> HttpStatus.UNPROCESSABLE_ENTITY;
            case TOO_MANY_REQUESTS -> HttpStatus.TOO_MANY_REQUESTS;
            case INTERNAL -> HttpStatus.INTERNAL_SERVER_ERROR;
            case SERVICE_UNAVAILABLE -> HttpStatus.SERVICE_UNAVAILABLE;
            case BAD_GATEWAY -> HttpStatus.BAD_GATEWAY;
        };
    }

    private static ResponseEntity<Map<String, Object>> error(HttpStatus status, String detail, String code) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("detail", detail);
        if (code != null) body.put("code", code);
        return ResponseEntity.status(status).body(body);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> unreadable(HttpMessageNotReadableException exception) {
        return invalid("body", "json_invalid", "JSON 请求体无效");
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> validation(MethodArgumentNotValidException exception) {
        List<Map<String, Object>> details = exception.getBindingResult().getFieldErrors().stream().map(error -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("loc", List.of("body", error.getField()));
            item.put("msg", error.getDefaultMessage());
            item.put("type", validationType(error.getCode()));
            return item;
        }).toList();
        return ResponseEntity.unprocessableEntity().body(Map.of("detail", details));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> parameterType(MethodArgumentTypeMismatchException exception) {
        Class<?> requiredType = exception.getRequiredType();
        String name = exception.getName() == null || exception.getName().isBlank() ? "query" : "query." + exception.getName();
        return invalid(name, parameterTypeCode(requiredType), parameterTypeMessage(requiredType));
    }

    private String parameterTypeCode(Class<?> requiredType) {
        if (isTemporal(requiredType)) return "datetime_parsing";
        if (isNumber(requiredType)) return "int_parsing";
        if (requiredType == Boolean.class || requiredType == boolean.class) return "bool_parsing";
        return "value_error";
    }

    private String parameterTypeMessage(Class<?> requiredType) {
        if (isTemporal(requiredType)) return "输入应为有效日期时间";
        if (isNumber(requiredType)) return "输入应为有效数字";
        if (requiredType == Boolean.class || requiredType == boolean.class) return "输入应为 true 或 false";
        return "参数格式无效";
    }

    private boolean isTemporal(Class<?> requiredType) {
        return requiredType != null && (java.time.temporal.Temporal.class.isAssignableFrom(requiredType)
                || java.util.Date.class.isAssignableFrom(requiredType));
    }

    private boolean isNumber(Class<?> requiredType) {
        return requiredType != null && (Number.class.isAssignableFrom(requiredType)
                || requiredType == int.class || requiredType == long.class || requiredType == double.class
                || requiredType == float.class || requiredType == short.class || requiredType == byte.class);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<Map<String, Object>> missingParameter(MissingServletRequestParameterException exception) {
        return invalid("query." + exception.getParameterName(), "missing", "Field required");
    }

    private ResponseEntity<Map<String, Object>> invalid(String location, String type, String message) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("loc", List.of(location.split("\\.")));
        detail.put("msg", message);
        detail.put("type", type);
        return ResponseEntity.unprocessableEntity().body(Map.of("detail", List.of(detail)));
    }

    private String validationType(String code) {
        if ("NotNull".equals(code)) return "missing";
        if ("Size".equals(code)) return "string_too_long";
        if ("Pattern".equals(code)) return "string_pattern_mismatch";
        if ("DecimalMin".equals(code)) return "greater_than_equal";
        if ("DecimalMax".equals(code)) return "less_than_equal";
        return "value_error";
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<Map<String, String>> methodNotAllowed(HttpRequestMethodNotSupportedException exception) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(Map.of("detail", "Method Not Allowed"));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, String>> notFound(NoResourceFoundException exception) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("detail", "Not Found"));
    }

    @ExceptionHandler(org.springframework.dao.DuplicateKeyException.class)
    public ResponseEntity<Map<String, String>> duplicateKey(org.springframework.dao.DuplicateKeyException exception) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("detail", "该记录已存在或与现有数据冲突"));
    }

    /** Any other data-access failure is an infrastructure problem, not a 500; hide internals. */
    @ExceptionHandler(org.springframework.dao.DataAccessException.class)
    public ResponseEntity<Map<String, String>> dataAccess(org.springframework.dao.DataAccessException exception) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("detail", "数据库暂不可用，请稍后重试"));
    }
}
