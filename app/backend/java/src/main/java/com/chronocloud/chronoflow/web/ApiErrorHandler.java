package com.chronocloud.chronoflow.web;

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
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> status(ResponseStatusException exception) {
        String detail = exception.getReason() == null ? HttpStatus.valueOf(exception.getStatusCode().value()).getReasonPhrase() : exception.getReason();
        if (exception.getStatusCode().value() == HttpStatus.UNPROCESSABLE_ENTITY.value())
            return invalid("body", "value_error", detail);
        return ResponseEntity.status(exception.getStatusCode()).body(Map.of("detail", detail));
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
        return invalid("query", "datetime_parsing", "输入应为有效日期时间");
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
}
