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

/** Runs only when explicitly given an isolated PostgreSQL test URL. */
@EnabledIfEnvironmentVariable(named = "SENSITIVE_TEST_DATABASE_URL", matches = ".+")
class SensitiveRecordMigrationPgTest {
    private final SensitiveRecordCodec codec = new SensitiveRecordCodec(
            new SensitiveDataCipher("test", Map.of("test", Base64.getEncoder().encodeToString(new byte[32]))), new ObjectMapper());

    @Test void migratesAndRerunsWithoutExposingOrLosingValues() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO events VALUES (11,7,'private event','private note','home','street',12.5,45.75,NULL)");
            execute(connection, "INSERT INTO todos VALUES (12,7,'private todo','office',1.5,2.5,NULL)");
            execute(connection, "INSERT INTO event_batch_requests VALUES (7,'request',repeat('a',64))");
            SensitiveRecordMigration.migrate(connection, codec);
            try (var statement = connection.createStatement(); var rows = statement.executeQuery("SELECT payload_hash FROM event_batch_requests")) {
                assertTrue(rows.next());
                assertEquals("a".repeat(64), codec.decryptBatchHash(7, "request", rows.getString(1)));
            }
            try (var statement = connection.createStatement(); var rows = statement.executeQuery("SELECT * FROM events")) {
                assertTrue(rows.next());
                assertEquals("", rows.getString("title"));
                assertNull(rows.getString("notes"));
                assertNull(rows.getString("place_name"));
                assertNull(rows.getString("address"));
                assertNull(rows.getObject("latitude"));
                String payload = rows.getString("protected_payload");
                assertFalse(payload.contains("private"));
                var data = codec.decryptEvent(7, "11", payload);
                assertEquals("private event", data.title());
                assertEquals("private note", data.notes());
                assertEquals("home", data.placeName());
                assertEquals("street", data.address());
                assertEquals(12.5, data.latitude());
                assertEquals(45.75, data.longitude());
                assertThrows(IllegalStateException.class, () -> codec.decryptEvent(7, "12", payload));
            }
            try (var statement = connection.createStatement(); var rows = statement.executeQuery("SELECT * FROM todos")) {
                assertTrue(rows.next());
                assertEquals("", rows.getString("title"));
                assertNull(rows.getString("place_name"));
                assertNull(rows.getObject("longitude"));
                var data = codec.decryptTodo(7, "12", rows.getString("protected_payload"));
                assertEquals("private todo", data.title());
                assertEquals("office", data.placeName());
                assertEquals(1.5, data.latitude());
                assertEquals(2.5, data.longitude());
            }
            SensitiveRecordMigration.migrate(connection, codec);
        });
    }

    @Test void rejectsInconsistentRowsAndRollsBackTheWholeMigration() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO events VALUES (11,7,'private event',NULL,NULL,NULL,NULL,NULL,NULL)");
            execute(connection, "INSERT INTO todos VALUES (12,7,'not cleared',NULL,NULL,NULL,'bad payload')");
            assertThrows(IllegalStateException.class, () -> SensitiveRecordMigration.migrate(connection, codec));
            try (var statement = connection.createStatement(); var rows = statement.executeQuery("SELECT title,protected_payload FROM events")) {
                assertTrue(rows.next());
                assertEquals("private event", rows.getString("title"));
                assertNull(rows.getString("protected_payload"));
            }
        });
    }

    private interface DatabaseTest { void run(Connection connection) throws Exception; }
    private void withSchema(DatabaseTest test) throws Exception {
        String schema = "encryption_test_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection connection = DriverManager.getConnection(System.getenv("SENSITIVE_TEST_DATABASE_URL"))) {
            execute(connection, "CREATE SCHEMA " + schema);
            try {
                execute(connection, "SET search_path TO " + schema);
                execute(connection, "CREATE TABLE events (id bigint primary key,user_id bigint,title text,notes text,place_name text,address text,latitude double precision,longitude double precision,protected_payload text)");
                execute(connection, "CREATE TABLE todos (id bigint primary key,user_id bigint,title text,place_name text,latitude double precision,longitude double precision,protected_payload text)");
                execute(connection, "CREATE TABLE event_batch_requests (user_id bigint,request_id text,payload_hash text)");
                test.run(connection);
            } finally {
                execute(connection, "DROP SCHEMA " + schema + " CASCADE");
            }
        }
    }

    private static void execute(Connection connection, String sql) throws Exception {
        try (var statement = connection.createStatement()) { statement.execute(sql); }
    }
}
