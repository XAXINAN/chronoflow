package com.chronocloud.chronoflow.common.http;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** Writes the same JSON error envelope from filters and MVC handlers. */
public final class ErrorResponseWriter {
    private static final ObjectMapper JSON = new ObjectMapper();

    private ErrorResponseWriter() {}

    public static void write(HttpServletResponse response, int status, String detail, String code) throws IOException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("detail", detail);
        if (code != null && !code.isBlank()) body.put("code", code);
        response.setStatus(status);
        response.setContentType("application/json");
        JSON.writeValue(response.getWriter(), body);
    }
}
