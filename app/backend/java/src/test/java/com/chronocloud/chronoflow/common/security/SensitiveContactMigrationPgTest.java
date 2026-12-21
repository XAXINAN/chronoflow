package com.chronocloud.chronoflow.common.security;

import static org.junit.jupiter.api.Assertions.*;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

@EnabledIfEnvironmentVariable(named = "SENSITIVE_TEST_DATABASE_URL", matches = ".+")
class SensitiveContactMigrationPgTest {
    private final ContactData contacts = new ContactData(
            new SensitiveDataCipher("test", Map.of("test", Base64.getEncoder().encodeToString(new byte[32]))),
            new ContactBlindIndex(Base64.getEncoder().encodeToString(new byte[32])));

    @Test void convertsContactAndOutboxDataAndCanRerun() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO users VALUES (1,'13800000000',NULL)");
            execute(connection, "INSERT INTO email_bindings VALUES (2,1,'owner@example.test',NULL)");
            execute(connection, "INSERT INTO sms_outbox VALUES (3,'13800000000',false,'recipient 13800000000')");
            SensitiveContactMigration.migrate(connection, contacts);
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT phone,phone_index FROM users WHERE id=1")) {
                assertTrue(rows.next());
                assertNotEquals("13800000000", rows.getString(1));
                assertEquals("13800000000", contacts.decryptPhone(1, rows.getString(1)));
                assertEquals(contacts.phoneIndex("13800000000"), rows.getString(2));
            }
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT email,email_index FROM email_bindings WHERE id=2")) {
                assertTrue(rows.next());
                assertEquals("owner@example.test", contacts.decryptEmail(1, rows.getString(1)));
                assertEquals(contacts.emailIndex("owner@example.test"), rows.getString(2));
            }
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT phone,phone_protected,last_error FROM sms_outbox WHERE id=3")) {
                assertTrue(rows.next());
                assertTrue(rows.getBoolean(2));
                assertNull(rows.getString(3));
                assertEquals("13800000000", contacts.decryptOutboxPhone(3, rows.getString(1)));
            }
            try (var s = connection.prepareStatement("SELECT count(*) FROM user_phone_fragments WHERE fragment_index=?")) {
                s.setString(1, contacts.phoneFragment("8000"));
                try (var rows = s.executeQuery()) { assertTrue(rows.next()); assertEquals(1, rows.getInt(1)); }
            }
            SensitiveContactMigration.migrate(connection, contacts);
        });
    }

    @Test void invalidPreexistingDataRollsBackAllContacts() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO users VALUES (1,'13800000000',NULL)");
            execute(connection, "INSERT INTO email_bindings VALUES (2,1,'not encrypted','bad index')");
            assertThrows(IllegalStateException.class, () -> SensitiveContactMigration.migrate(connection, contacts));
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT phone,phone_index FROM users WHERE id=1")) {
                assertTrue(rows.next());
                assertEquals("13800000000", rows.getString(1));
                assertNull(rows.getString(2));
            }
        });
    }

    @Test void rotationChangesAllIndexesAndFailureRollsBack() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO users VALUES (1,'13800000000',NULL)");
            execute(connection, "INSERT INTO email_bindings VALUES (2,1,'owner@example.test',NULL)");
            SensitiveContactMigration.migrate(connection, contacts);
            byte[] nextKey = new byte[32]; nextKey[0] = 1;
            var next = new ContactData(new SensitiveDataCipher("test", Map.of("test", Base64.getEncoder().encodeToString(new byte[32]))),
                    new ContactBlindIndex(Base64.getEncoder().encodeToString(nextKey)));
            ContactIndexRotation.rotate(connection, contacts, next);
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT phone_index FROM users WHERE id=1")) {
                assertTrue(rows.next()); assertEquals(next.phoneIndex("13800000000"), rows.getString(1));
            }
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT email_index FROM email_bindings WHERE id=2")) {
                assertTrue(rows.next()); assertEquals(next.emailIndex("owner@example.test"), rows.getString(1));
            }
            try (var s = connection.prepareStatement("SELECT count(*) FROM user_phone_fragments WHERE fragment_index=?")) {
                s.setString(1, next.phoneFragment("8000"));
                try (var rows = s.executeQuery()) { assertTrue(rows.next()); assertEquals(1, rows.getInt(1)); }
            }
            assertThrows(IllegalStateException.class, () -> ContactIndexRotation.rotate(connection, contacts, next));
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT phone_index FROM users WHERE id=1")) {
                assertTrue(rows.next()); assertEquals(next.phoneIndex("13800000000"), rows.getString(1));
            }
        });
    }

    @Test void migratesMoreRowsThanTheCursorFetchWindow() throws Exception {
        withSchema(connection -> {
            execute(connection, "INSERT INTO users SELECT i,'13' || lpad(i::text,9,'0'),NULL FROM generate_series(1,150) i");
            SensitiveContactMigration.migrate(connection, contacts);
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT count(*) FROM users WHERE phone_index IS NOT NULL AND phone LIKE 'cf1.%'")) {
                assertTrue(rows.next()); assertEquals(150, rows.getInt(1));
            }
            try (var s = connection.createStatement(); var rows = s.executeQuery("SELECT count(DISTINCT user_id) FROM user_phone_fragments")) {
                assertTrue(rows.next()); assertEquals(150, rows.getInt(1));
            }
        });
    }

    private interface DatabaseTest { void run(Connection connection) throws Exception; }
    private void withSchema(DatabaseTest test) throws Exception {
        String schema = "contact_test_" + UUID.randomUUID().toString().replace("-", "");
        try (Connection connection = DriverManager.getConnection(System.getenv("SENSITIVE_TEST_DATABASE_URL"))) {
            execute(connection, "CREATE SCHEMA " + schema);
            try {
                execute(connection, "SET search_path TO " + schema);
                execute(connection, "CREATE TABLE users(id bigint primary key, phone text not null, phone_index text unique)");
                execute(connection, "CREATE TABLE email_bindings(id bigint primary key, user_id bigint, email text not null, email_index text unique)");
                execute(connection, "CREATE TABLE sms_outbox(id bigint primary key, phone text not null, phone_protected boolean not null, last_error text)");
                execute(connection, "CREATE TABLE user_phone_fragments(user_id bigint not null, fragment_index text not null, primary key(user_id,fragment_index))");
                test.run(connection);
            } finally { execute(connection, "DROP SCHEMA " + schema + " CASCADE"); }
        }
    }

    private static void execute(Connection connection, String sql) throws Exception {
        try (var statement = connection.createStatement()) { statement.execute(sql); }
    }
}
