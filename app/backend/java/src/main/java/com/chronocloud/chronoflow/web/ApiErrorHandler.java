package com.chronocloud.chronoflow.web;

import java.util.Map;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Set;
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
    /** Details that mean the account itself was disabled. */
    private static final Set<String> ACCOUNT_DISABLED_DETAILS = Set.of("Account disabled", "管理员账号已停用");
    /** Details that mean the admin's tenant is unavailable. */
    private static final Set<String> TENANT_DISABLED_DETAILS = Set.of(
            "所属租户已停用，请联系平台管理员", "租户已停用", "租户管理员未绑定有效租户");
    /** Details that mean the session must be discarded for another reason. */
    private static final Set<String> SESSION_INVALID_DETAILS = Set.of("会话已失效", "Session invalid");

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> status(ResponseStatusException exception) {
        String detail = exception.getReason() == null ? HttpStatus.valueOf(exception.getStatusCode().value()).getReasonPhrase() : exception.getReason();
        if (exception.getStatusCode().value() == HttpStatus.UNPROCESSABLE_ENTITY.value())
            return invalid("body", "value_error", detail);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("detail", detail);
        String code = authCode(exception.getStatusCode().value(), detail);
        if (code != null) body.put("code", code);
        return ResponseEntity.status(exception.getStatusCode()).body(body);
    }

    /**
     * Machine-readable authentication state for clients that must distinguish
     * an expired/invalid session from an ordinary permission failure. Ordinary
     * 403 responses carry {@code forbidden}; non-auth errors carry no code.
     */
    public static String authCode(int status, String detail) {
        if (status == HttpStatus.UNAUTHORIZED.value()) return "unauthenticated";
        if (status == HttpStatus.FORBIDDEN.value()) {
            if (detail != null && ACCOUNT_DISABLED_DETAILS.contains(detail)) return "account_disabled";
            if (detail != null && TENANT_DISABLED_DETAILS.contains(detail)) return "tenant_disabled";
            if (detail != null && SESSION_INVALID_DETAILS.contains(detail)) return "session_invalid";
            return "forbidden";
        }
        if (detail != null && SESSION_INVALID_DETAILS.contains(detail)) return "session_invalid";
        return null;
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

    /** 兜底：捕获所有未处理的异常，记录到日志并返回明确错误，便于定位。 */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> catchAll(Exception exception) {
        exception.printStackTrace();
        String msg = exception.getMessage() == null ? exception.getClass().getSimpleName() : exception.getMessage();
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("detail", "内部错误：" + msg));
    }
}
