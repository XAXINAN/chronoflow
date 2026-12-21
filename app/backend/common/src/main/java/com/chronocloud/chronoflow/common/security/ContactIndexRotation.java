package com.chronocloud.chronoflow.common.security;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;

/** Offline atomic reindexing; old and new application writers must be stopped. */
public final class ContactIndexRotation {
    private ContactIndexRotation() {}

    public static void main(String[] args) throws Exception {
        if (args.length != 0) throw new IllegalArgumentException("Index rotation does not accept arguments");
        String keys = required("SENSITIVE_DATA_KEYS");
        var cipher = SensitiveDataKeys.fromConfiguration(required("SENSITIVE_DATA_ACTIVE_KEY"), keys);
        String oldKey = required("SENSITIVE_CONTACT_INDEX_KEY"), nextKey = required("SENSITIVE_CONTACT_INDEX_NEXT_KEY");
        var oldIndex = SensitiveDataKeys.contactIndex(oldKey, keys);
        var nextIndex = SensitiveDataKeys.contactIndex(nextKey, keys);
        if (java.security.MessageDigest.isEqual(java.util.Base64.getDecoder().decode(oldKey), java.util.Base64.getDecoder().decode(nextKey))) {
            throw new IllegalStateException("New contact index key must differ from current key");
        }
        var oldContacts = new ContactData(cipher, oldIndex);
        var nextContacts = new ContactData(cipher, nextIndex);
        try (Connection connection = DriverManager.getConnection(required("SPRING_DATASOURCE_URL"),
                required("SPRING_DATASOURCE_USERNAME"), required("SPRING_DATASOURCE_PASSWORD"))) {
            rotate(connection, oldContacts, nextContacts);
        }
        System.out.println("Contact search indexes rebuilt successfully");
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException(name + " is required");
        return value;
    }

    public static void rotate(Connection connection, ContactData oldContacts, ContactData nextContacts) throws SQLException {
        if (!connection.getAutoCommit()) throw new IllegalArgumentException("Index rotation requires a fresh connection");
        connection.setAutoCommit(false);
        try {
            try (var lock = connection.createStatement()) {
                lock.execute("LOCK TABLE users, email_bindings, user_phone_fragments IN ACCESS EXCLUSIVE MODE");
            }
            rotateUsers(connection, oldContacts, nextContacts);
            rotateEmails(connection, oldContacts, nextContacts);
            connection.commit();
        } catch (RuntimeException | SQLException e) {
            try { connection.rollback(); } catch (SQLException rollback) { e.addSuppressed(rollback); }
            throw e;
        } finally { connection.setAutoCommit(true); }
    }

    private static void rotateUsers(Connection connection, ContactData oldContacts, ContactData nextContacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,phone,phone_index FROM users ORDER BY id");
             var update = connection.prepareStatement("UPDATE users SET phone_index=? WHERE id=?");
             var clear = connection.prepareStatement("DELETE FROM user_phone_fragments WHERE user_id=?");
             var insert = connection.prepareStatement("INSERT INTO user_phone_fragments(user_id,fragment_index) VALUES (?,?)")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1);
                    String phone = oldContacts.decryptPhone(id, rows.getString(2));
                    if (!oldContacts.phoneIndex(phone).equals(rows.getString(3))) throw new IllegalStateException("Current phone index mismatch for user " + id);
                    update.setString(1, nextContacts.phoneIndex(phone)); update.setLong(2, id);
                    if (update.executeUpdate() != 1) throw new SQLException("Phone reindex row count mismatch");
                    clear.setLong(1, id); clear.executeUpdate();
                    for (String fragment : nextContacts.phoneFragments(phone)) {
                        insert.setLong(1, id); insert.setString(2, fragment); insert.addBatch();
                    }
                    insert.executeBatch();
                }
            }
        }
    }

    private static void rotateEmails(Connection connection, ContactData oldContacts, ContactData nextContacts) throws SQLException {
        try (var query = connection.prepareStatement("SELECT id,user_id,email,email_index FROM email_bindings ORDER BY id");
             var update = connection.prepareStatement("UPDATE email_bindings SET email_index=? WHERE id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong(1), owner = rows.getLong(2);
                    String email = oldContacts.decryptEmail(owner, rows.getString(3));
                    if (!oldContacts.emailIndex(email).equals(rows.getString(4))) throw new IllegalStateException("Current email index mismatch for binding " + id);
                    update.setString(1, nextContacts.emailIndex(email)); update.setLong(2, id);
                    if (update.executeUpdate() != 1) throw new SQLException("Email reindex row count mismatch");
                }
            }
        }
    }
}
