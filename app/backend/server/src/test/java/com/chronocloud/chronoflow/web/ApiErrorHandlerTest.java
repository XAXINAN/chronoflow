package com.chronocloud.chronoflow.web;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ApiErrorHandlerTest {
    private final ApiErrorHandler handler = new ApiErrorHandler();

    private Map<String, Object> detail(String parameter, Class<?> requiredType) {
        var exception = new MethodArgumentTypeMismatchException("value", requiredType, parameter, null, null);
        ResponseEntity<Map<String, Object>> response = handler.parameterType(exception);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> details = (List<Map<String, Object>>) response.getBody().get("detail");
        return details.getFirst();
    }

    @Test
    void reportsNumbersAsNumericParsingErrors() {
        var item = detail("limit", int.class);
        assertEquals(List.of("query", "limit"), item.get("loc"));
        assertEquals("int_parsing", item.get("type"));
        assertEquals("输入应为有效数字", item.get("msg"));
    }

    @Test
    void reportsTemporalParametersAsDateParsingErrors() {
        var item = detail("since", OffsetDateTime.class);
        assertEquals("datetime_parsing", item.get("type"));
        assertEquals("输入应为有效日期时间", item.get("msg"));
    }

    @Test
    void reportsBooleanParametersAsBooleanParsingErrors() {
        var item = detail("active", boolean.class);
        assertEquals("bool_parsing", item.get("type"));
        assertEquals("输入应为 true 或 false", item.get("msg"));
    }
}
