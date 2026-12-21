package com.chronocloud.chronoflow.common.security;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

/** Offline contact migration. All old writers must remain stopped throughout migration and cutover. */
public final class SensitiveContactMigration {
    private SensitiveContactMigration() {}

    public static void main(String[] args) throws Exception {
        if (args.length != 0) throw new IllegalArgumentException("Migration does not accept arguments");
        String encryptionKeys = required("SENSITIVE_DATA_KEYS");
        var cipher = SensitiveDataKeys.fromConfiguration(required("SENSITIVE_DATA_ACTIVE_KEY"), encryptionKeys);
        var contacts = new ContactData(cipher, SensitiveDataKeys.contactIndex(required("SENSITIVE_CONTACT_INDEX_KEY"), encryptionKeys));
        try (Connection connection = DriverManager.getConnection(required("SPRING_DATASOURCE_URL"),
                required("SPRING_DATASOURCE_USERNAME"), required("SPRING_DATASOURCE_PASSWORD"))) {
            migrate(connection, contacts);
        }
        System.out.println("Sensitive contact migration committed successfully");
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException(name + " is required");
        return value;
    }

    public static void migrate(Connection connection, ContactData contacts) throws SQLException {
        if (!connection.getAutoCommit()) throw new IllegalArgumentException("Migration requires a fresh connection");
        connection.setAutoCommit(false);
        try {
            try (var lock = connection.createStatement()) {
                lock.execute("LOCK TABLE users, email_bindings, sms_outbox, user_phone_fragments IN ACCESS EXCLUSIVE MODE");
            }
            migrateUsers(connection, contacts);
            migrateEmails(connection, contacts);
            migrateOutbox(connection, contacts);
            connection.commit();
        } catch (RuntimeException | SQLException e) {
            try { connection.rollback(); } catch (SQLException rollback) { e.addSuppressed(rollback); }
            throw e;
        } finally { connection.setAutoCommit(true); }
    }

    private static void migrateUsers(Connection connection, ContactData contacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,phone,phone_index FROM users ORDER BY id");
             var update = connection.prepareStatement("UPDATE users SET phone=?,phone_index=? WHERE id=?");
             var clear = connection.prepareStatement("DELETE FROM user_phone_fragments WHERE user_id=?");
             var insert = connection.prepareStatement("INSERT INTO user_phone_fragments(user_id,fragment_index) VALUES (?,?)")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1);
                    String stored = rows.getString(2), index = rows.getString(3);
                    String phone = index == null ? stored : contacts.decryptPhone(id, stored);
                    String expected = contacts.phoneIndex(phone);
                    if (index != null && !expected.equals(index)) throw new IllegalStateException("User contact index mismatch for " + id);
                    if (index == null) {
                        update.setString(1, contacts.encryptPhone(id, phone)); update.setString(2, expected); update.setLong(3, id);
                        if (update.executeUpdate() != 1) throw new SQLException("User migration row count mismatch");
                    }
                    clear.setLong(1, id); clear.executeUpdate();
                    for (String fragment : contacts.phoneFragments(phone)) {
                        insert.setLong(1, id); insert.setString(2, fragment); insert.addBatch();
                    }
                    insert.executeBatch();
                }
            }
        }
    }

    private static void migrateEmails(Connection connection, ContactData contacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,user_id,email,email_index FROM email_bindings ORDER BY id");
             var update = connection.prepareStatement("UPDATE email_bindings SET email=?,email_index=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1), userId = rows.getLong(2);
                    String stored = rows.getString(3), index = rows.getString(4);
                    String email = index == null ? stored : contacts.decryptEmail(userId, stored);
                    String expected = contacts.emailIndex(email);
                    if (index != null && !expected.equals(index)) throw new IllegalStateException("Email index mismatch for binding " + id);
                    if (index == null) {
                        update.setString(1, contacts.encryptEmail(userId, email)); update.setString(2, expected); update.setLong(3, id);
                        if (update.executeUpdate() != 1) throw new SQLException("Email migration row count mismatch");
                    }
                }
            }
        }
    }

    private static void migrateOutbox(Connection connection, ContactData contacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,phone,phone_protected FROM sms_outbox ORDER BY id");
             var update = connection.prepareStatement("UPDATE sms_outbox SET phone=?,phone_protected=true WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1);
                    String phone = rows.getString(2);
                    if (rows.getBoolean(3)) { contacts.decryptOutboxPhone(id, phone); continue; }
                    update.setString(1, contacts.encryptOutboxPhone(id, phone)); update.setLong(2, id);
                    if (update.executeUpdate() != 1) throw new SQLException("Outbox migration row count mismatch");
                }
            }
        }
        // Historical provider errors may contain recipients or message content.
        try (var clearErrors = connection.createStatement()) {
            clearErrors.executeUpdate("UPDATE sms_outbox SET last_error=NULL WHERE last_error IS NOT NULL");
        }
    }
}
