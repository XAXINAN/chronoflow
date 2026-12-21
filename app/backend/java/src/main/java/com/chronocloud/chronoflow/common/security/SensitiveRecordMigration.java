package com.chronocloud.chronoflow.common.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;

/** One-off offline migration. Stop every old application writer before running. */
public final class SensitiveRecordMigration {
    private SensitiveRecordMigration() {}

    public static void main(String[] args) throws Exception {
        if (args.length != 0) throw new IllegalArgumentException("Migration does not accept arguments");
        String url = required("SPRING_DATASOURCE_URL");
        String username = required("SPRING_DATASOURCE_USERNAME");
        String password = required("SPRING_DATASOURCE_PASSWORD");
        var cipher = SensitiveDataKeys.fromConfiguration(required("SENSITIVE_DATA_ACTIVE_KEY"), required("SENSITIVE_DATA_KEYS"));
        var codec = new SensitiveRecordCodec(cipher, new ObjectMapper());
        try (Connection connection = DriverManager.getConnection(url, username, password)) {
            migrate(connection, codec);
        }
        System.out.println("Sensitive event and todo migration committed successfully");
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException(name + " is required");
        return value;
    }

    public static void migrate(Connection connection, SensitiveRecordCodec codec) throws SQLException {
        if (!connection.getAutoCommit()) throw new IllegalArgumentException("Migration requires a fresh connection");
        connection.setAutoCommit(false);
        try {
            try (var statement = connection.createStatement()) {
                statement.execute("LOCK TABLE events, todos, event_batch_requests IN ACCESS EXCLUSIVE MODE");
            }
            migrateEvents(connection, codec);
            migrateTodos(connection, codec);
            migrateBatchHashes(connection, codec);
            connection.commit();
        } catch (RuntimeException | SQLException e) {
            try { connection.rollback(); } catch (SQLException rollback) { e.addSuppressed(rollback); }
            throw e;
        } finally {
            connection.setAutoCommit(true);
        }
    }

    private static void migrateEvents(Connection connection, SensitiveRecordCodec codec) throws SQLException {
        String select = "SELECT id,user_id,title,notes,place_name,address,latitude,longitude,protected_payload FROM events ORDER BY id";
        String update = "UPDATE events SET title='',notes=NULL,place_name=NULL,address=NULL,latitude=NULL,longitude=NULL,protected_payload=? WHERE id=?";
        try (var query = connection.prepareStatement(select); var write = connection.prepareStatement(update)) {
            query.setFetchSize(256);
            try (ResultSet rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong("id"), owner = rows.getLong("user_id");
                    String payload = rows.getString("protected_payload");
                    if (payload != null) {
                        if (!cleanEvent(rows)) throw new IllegalStateException("Inconsistent protected event " + id);
                        codec.decryptEvent(owner, Long.toString(id), payload);
                        continue;
                    }
                    var values = new SensitiveRecordCodec.EventValues(rows.getString("title"), rows.getString("notes"),
                            rows.getString("place_name"), rows.getString("address"), number(rows, "latitude"), number(rows, "longitude"));
                    write.setString(1, codec.encryptEvent(owner, Long.toString(id), values));
                    write.setLong(2, id);
                    if (write.executeUpdate() != 1) throw new SQLException("Event migration row count mismatch");
                }
            }
        }
    }

    private static boolean cleanEvent(ResultSet row) throws SQLException {
        return "".equals(row.getString("title")) && row.getString("notes") == null && row.getString("place_name") == null
                && row.getString("address") == null && row.getObject("latitude") == null && row.getObject("longitude") == null;
    }

    private static void migrateTodos(Connection connection, SensitiveRecordCodec codec) throws SQLException {
        String select = "SELECT id,user_id,title,place_name,latitude,longitude,protected_payload FROM todos ORDER BY id";
        String update = "UPDATE todos SET title='',place_name=NULL,latitude=NULL,longitude=NULL,protected_payload=? WHERE id=?";
        try (var query = connection.prepareStatement(select); var write = connection.prepareStatement(update)) {
            query.setFetchSize(256);
            try (ResultSet rows = query.executeQuery()) {
                while (rows.next()) {
                    long id = rows.getLong("id"), owner = rows.getLong("user_id");
                    String payload = rows.getString("protected_payload");
                    if (payload != null) {
                        if (!cleanTodo(rows)) throw new IllegalStateException("Inconsistent protected todo " + id);
                        codec.decryptTodo(owner, Long.toString(id), payload);
                        continue;
                    }
                    var values = new SensitiveRecordCodec.TodoValues(rows.getString("title"), rows.getString("place_name"),
                            number(rows, "latitude"), number(rows, "longitude"));
                    write.setString(1, codec.encryptTodo(owner, Long.toString(id), values));
                    write.setLong(2, id);
                    if (write.executeUpdate() != 1) throw new SQLException("Todo migration row count mismatch");
                }
            }
        }
    }

    private static boolean cleanTodo(ResultSet row) throws SQLException {
        return "".equals(row.getString("title")) && row.getString("place_name") == null
                && row.getObject("latitude") == null && row.getObject("longitude") == null;
    }

    private static Double number(ResultSet rows, String column) throws SQLException {
        Object value = rows.getObject(column);
        return value == null ? null : ((Number) value).doubleValue();
    }

    private static void migrateBatchHashes(Connection connection, SensitiveRecordCodec codec) throws SQLException {
        try (var query = connection.prepareStatement("SELECT user_id,request_id,payload_hash FROM event_batch_requests ORDER BY user_id,request_id");
             var update = connection.prepareStatement("UPDATE event_batch_requests SET payload_hash=? WHERE user_id=? AND request_id=?")) {
            query.setFetchSize(128);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    long owner = rows.getLong(1);
                    String request = rows.getString(2), value = rows.getString(3);
                    if (value.startsWith("cf1.")) {
                        String decrypted = codec.decryptBatchHash(owner, request, value);
                        if (!decrypted.matches("[0-9a-f]{64}")) throw new IllegalStateException("Invalid protected batch hash");
                    } else {
                        if (!value.matches("[0-9a-f]{64}")) throw new IllegalStateException("Invalid legacy batch hash");
                        update.setString(1, codec.encryptBatchHash(owner, request, value));
                        update.setLong(2, owner); update.setString(3, request);
                        if (update.executeUpdate() != 1) throw new SQLException("Batch hash migration row count mismatch");
                    }
                }
            }
        }
    }
}
