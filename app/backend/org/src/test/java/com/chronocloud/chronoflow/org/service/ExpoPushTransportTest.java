package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class ExpoPushTransportTest {
    private static final String VALID_TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
    private static final String INVALID_TOKEN = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";

    @Test
    void sendsExpoPayloadAndReturnsDeviceNotRegisteredTokens() throws Exception {
        ObjectMapper json = new ObjectMapper();
        AtomicReference<String> body = new AtomicReference<>();
        AtomicReference<String> authorization = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/push", exchange -> {
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] response = ("""
                    {"data":[{"status":"ok","id":"ticket-1"},{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}}]}
                    """).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        server.start();
        try {
            ExpoPushTransport transport = new ExpoPushTransport(
                    json,
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/push",
                    "server-token",
                    true,
                    5,
                    "test");
            List<String> invalid = transport.send(List.of(
                    new GroupPushTransport.Message(VALID_TOKEN, Map.of("source", "group", "groupId", 9L)),
                    new GroupPushTransport.Message(INVALID_TOKEN, Map.of("source", "group", "groupId", 9L))));

            assertEquals(List.of(INVALID_TOKEN), invalid);
            assertEquals("Bearer server-token", authorization.get());
            JsonNode payload = json.readTree(body.get());
            assertEquals(2, payload.size());
            assertEquals(VALID_TOKEN, payload.get(0).path("to").asText());
            assertEquals("chronoflow-groups-private", payload.get(0).path("channelId").asText());
            assertEquals("high", payload.get(0).path("priority").asText());
            assertEquals("时纪流", payload.get(0).path("title").asText());
            assertEquals("你有一条新的群组通知", payload.get(0).path("body").asText());
            assertEquals("group", payload.get(0).path("data").path("source").asText());
            assertEquals(9L, payload.get(0).path("data").path("groupId").asLong());
            assertTrue(payload.get(1).path("data").isObject());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void productionRejectsPlainHttpPushEndpoint() {
        ObjectMapper json = new ObjectMapper();
        assertThrows(IllegalArgumentException.class, () -> new ExpoPushTransport(
                json,
                "http://push.example.test/send",
                "",
                false,
                5,
                "production"));
    }
}
