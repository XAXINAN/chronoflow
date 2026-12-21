package com.chronocloud.chronoflow.common.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

/** Offline authenticated re-encryption using the configured active key. */
public final class SensitiveDataRotation {
    private SensitiveDataRotation() {}

    public static void main(String[] args) throws Exception {
        if (args.length != 0) throw new IllegalArgumentException("Data-key rotation does not accept arguments");
        String keys = required("SENSITIVE_DATA_KEYS");
        var cipher = SensitiveDataKeys.fromConfiguration(required("SENSITIVE_DATA_ACTIVE_KEY"), keys);
        var records = new SensitiveRecordCodec(cipher, new ObjectMapper());
        var contacts = new ContactData(cipher, SensitiveDataKeys.contactIndex(required("SENSITIVE_CONTACT_INDEX_KEY"), keys));
        try (Connection connection = DriverManager.getConnection(required("SPRING_DATASOURCE_URL"),
                required("SPRING_DATASOURCE_USERNAME"), required("SPRING_DATASOURCE_PASSWORD"))) {
            rotate(connection, records, contacts);
        }
        System.out.println("Sensitive data re-encryption committed successfully");
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException(name + " is required");
        return value;
    }

    public static void rotate(Connection connection, SensitiveRecordCodec records, ContactData contacts) throws SQLException {
        if (!connection.getAutoCommit()) throw new IllegalArgumentException("Data rotation requires a fresh connection");
        connection.setAutoCommit(false);
        try {
            try (var lock = connection.createStatement()) {
                lock.execute("LOCK TABLE users, email_bindings, sms_outbox, events, todos, event_batch_requests IN ACCESS EXCLUSIVE MODE");
            }
            rotateRows(connection, records, contacts);
            connection.commit();
        } catch (RuntimeException | SQLException e) {
            try { connection.rollback(); } catch (SQLException rollback) { e.addSuppressed(rollback); }
            throw e;
        } finally { connection.setAutoCommit(true); }
    }

    private static void rotateRows(Connection connection, SensitiveRecordCodec records, ContactData contacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,user_id,protected_payload FROM events ORDER BY id");
             var update = connection.prepareStatement("UPDATE events SET protected_payload=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1), owner = rows.getLong(2);
                    update.setString(1, records.encryptEvent(owner, Long.toString(id), records.decryptEvent(owner, Long.toString(id), rows.getString(3))));
                    update.setLong(2, id); requireOne(update.executeUpdate());
                }
            }
        }
        try (var query = connection.prepareStatement("SELECT id,user_id,protected_payload FROM todos ORDER BY id");
             var update = connection.prepareStatement("UPDATE todos SET protected_payload=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1), owner = rows.getLong(2);
                    update.setString(1, records.encryptTodo(owner, Long.toString(id), records.decryptTodo(owner, Long.toString(id), rows.getString(3))));
                    update.setLong(2, id); requireOne(update.executeUpdate());
                }
            }
        }
        try (var query = connection.prepareStatement("SELECT user_id,request_id,payload_hash FROM event_batch_requests ORDER BY user_id,request_id");
             var update = connection.prepareStatement("UPDATE event_batch_requests SET payload_hash=? WHERE user_id=? AND request_id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long owner = rows.getLong(1); String request = rows.getString(2);
                    update.setString(1, records.encryptBatchHash(owner, request, records.decryptBatchHash(owner, request, rows.getString(3))));
                    update.setLong(2, owner); update.setString(3, request); requireOne(update.executeUpdate());
                }
            }
        }
        try (var query = connection.prepareStatement("SELECT id,phone,phone_index FROM users ORDER BY id");
             var update = connection.prepareStatement("UPDATE users SET phone=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1); String phone = contacts.decryptPhone(id, rows.getString(2));
                    if (!contacts.phoneIndex(phone).equals(rows.getString(3))) throw new IllegalStateException("Phone index mismatch during rotation");
                    update.setString(1, contacts.encryptPhone(id, phone)); update.setLong(2, id); requireOne(update.executeUpdate());
                }
            }
        }
        try (var query = connection.prepareStatement("SELECT id,user_id,email,email_index FROM email_bindings ORDER BY id");
             var update = connection.prepareStatement("UPDATE email_bindings SET email=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1), owner = rows.getLong(2); String email = contacts.decryptEmail(owner, rows.getString(3));
                    if (!contacts.emailIndex(email).equals(rows.getString(4))) throw new IllegalStateException("Email index mismatch during rotation");
                    update.setString(1, contacts.encryptEmail(owner, email)); update.setLong(2, id); requireOne(update.executeUpdate());
                }
            }
        }
        try (var query = connection.prepareStatement("SELECT id,phone,phone_protected FROM sms_outbox ORDER BY id");
             var update = connection.prepareStatement("UPDATE sms_outbox SET phone=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1);
                    if (!rows.getBoolean(3)) throw new IllegalStateException("Outbox phone has not been migrated");
                    update.setString(1, contacts.encryptOutboxPhone(id, contacts.decryptOutboxPhone(id, rows.getString(2))));
                    update.setLong(2, id); requireOne(update.executeUpdate());
                }
            }
        }
    }

    private static void requireOne(int count) throws SQLException {
        if (count != 1) throw new SQLException("Sensitive data rotation row count mismatch");
    }
}
