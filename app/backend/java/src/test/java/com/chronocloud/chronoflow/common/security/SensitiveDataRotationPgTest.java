package com.chronocloud.chronoflow.common.security;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

@EnabledIfEnvironmentVariable(named = "SENSITIVE_TEST_DATABASE_URL", matches = ".+")
class SensitiveDataRotationPgTest {
    @Test void rotatesAllDataAndRollsBackWhenAnyCiphertextIsInvalid() throws Exception {
        byte[] key1 = new byte[32], key2 = new byte[32], indexKey = new byte[32];
        key2[0] = 1; indexKey[0] = 2;
        String oldKey = Base64.getEncoder().encodeToString(key1), newKey = Base64.getEncoder().encodeToString(key2);
        var oldCipher = new SensitiveDataCipher("old", Map.of("old", oldKey));
        var newCipher = new SensitiveDataCipher("new", Map.of("old", oldKey, "new", newKey));
        var index = new ContactBlindIndex(Base64.getEncoder().encodeToString(indexKey));
        var oldContacts = new ContactData(oldCipher, index); var nextContacts = new ContactData(newCipher, index);
        var oldRecords = new SensitiveRecordCodec(oldCipher, new ObjectMapper());
        var nextRecords = new SensitiveRecordCodec(newCipher, new ObjectMapper());
        String schema = "rotation_test_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection connection = DriverManager.getConnection(System.getenv("SENSITIVE_TEST_DATABASE_URL"))) {
            execute(connection, "CREATE SCHEMA " + schema);
            try {
                execute(connection, "SET search_path TO " + schema);
                execute(connection, "CREATE TABLE users(id bigint primary key, phone text, phone_index text)");
                execute(connection, "CREATE TABLE email_bindings(id bigint primary key, user_id bigint, email text, email_index text)");
                execute(connection, "CREATE TABLE sms_outbox(id bigint primary key, phone text, phone_protected boolean)");
                execute(connection, "CREATE TABLE events(id bigint primary key,user_id bigint,protected_payload text)");
                execute(connection, "CREATE TABLE todos(id bigint primary key,user_id bigint,protected_payload text)");
                execute(connection, "CREATE TABLE event_batch_requests(user_id bigint,request_id text,payload_hash text)");
                try (var s = connection.prepareStatement("INSERT INTO users VALUES (1,?,?)")) {
                    s.setString(1, oldContacts.encryptPhone(1, "13800000000")); s.setString(2, oldContacts.phoneIndex("13800000000")); s.executeUpdate();
                }
                try (var s = connection.prepareStatement("INSERT INTO email_bindings VALUES (2,1,?,?)")) {
                    s.setString(1, oldContacts.encryptEmail(1, "a@example.test")); s.setString(2, oldContacts.emailIndex("a@example.test")); s.executeUpdate();
                }
                try (var s = connection.prepareStatement("INSERT INTO sms_outbox VALUES (3,?,true)")) {
                    s.setString(1, oldContacts.encryptOutboxPhone(3, "13800000000")); s.executeUpdate();
                }
                try (var s = connection.prepareStatement("INSERT INTO events VALUES (4,1,?)")) {
                    s.setString(1, oldRecords.encryptEvent(1, "4", new SensitiveRecordCodec.EventValues("event", "note", null, null, null, null))); s.executeUpdate();
                }
                try (var s = connection.prepareStatement("INSERT INTO todos VALUES (5,1,?)")) {
                    s.setString(1, oldRecords.encryptTodo(1, "5", new SensitiveRecordCodec.TodoValues("todo", null, null, null))); s.executeUpdate();
                }
                try (var s = connection.prepareStatement("INSERT INTO event_batch_requests VALUES (1,'request',?)")) {
                    s.setString(1, oldRecords.encryptBatchHash(1, "request", "a".repeat(64))); s.executeUpdate();
                }
                execute(connection, "UPDATE todos SET protected_payload='broken'");
                assertThrows(IllegalStateException.class, () -> SensitiveDataRotation.rotate(connection, nextRecords, nextContacts));
                assertTrue(value(connection, "SELECT protected_payload FROM events").startsWith("cf1.old."));
                try (var s = connection.prepareStatement("UPDATE todos SET protected_payload=?")) {
                    s.setString(1, oldRecords.encryptTodo(1, "5", new SensitiveRecordCodec.TodoValues("todo", null, null, null))); s.executeUpdate();
                }
                SensitiveDataRotation.rotate(connection, nextRecords, nextContacts);
                for (String sql : new String[] {"SELECT phone FROM users", "SELECT email FROM email_bindings", "SELECT phone FROM sms_outbox", "SELECT protected_payload FROM events", "SELECT protected_payload FROM todos", "SELECT payload_hash FROM event_batch_requests"}) {
                    assertTrue(value(connection, sql).startsWith("cf1.new."));
                }
                assertEquals("event", nextRecords.decryptEvent(1, "4", value(connection, "SELECT protected_payload FROM events")).title());
                assertEquals("a".repeat(64), nextRecords.decryptBatchHash(1, "request", value(connection, "SELECT payload_hash FROM event_batch_requests")));
            } finally { execute(connection, "DROP SCHEMA " + schema + " CASCADE"); }
        }
    }

    private static String value(Connection connection, String sql) throws Exception {
        try (var statement = connection.createStatement(); var rows = statement.executeQuery(sql)) { assertTrue(rows.next()); return rows.getString(1); }
    }
    private static void execute(Connection connection, String sql) throws Exception {
        try (var statement = connection.createStatement()) { statement.execute(sql); }
    }
}
