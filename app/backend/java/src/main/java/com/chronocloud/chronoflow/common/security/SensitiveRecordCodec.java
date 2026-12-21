package com.chronocloud.chronoflow.common.security;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Objects;

/** Serializes a record's private fields into a single authenticated payload. */
public final class SensitiveRecordCodec {
    private final SensitiveDataCipher cipher;
    private final ObjectMapper json;

    public SensitiveRecordCodec(SensitiveDataCipher cipher, ObjectMapper json) {
        this.cipher = Objects.requireNonNull(cipher);
        this.json = Objects.requireNonNull(json);
    }

    public record EventValues(String title, String notes, String placeName, String address,
                              Double latitude, Double longitude) {}
    public record TodoValues(String title, String placeName, Double latitude, Double longitude) {}

    public String encryptEvent(long owner, String record, EventValues value) {
        return encrypt("events", owner, record, value);
    }
    public EventValues decryptEvent(long owner, String record, String value) {
        return decrypt("events", owner, record, value, EventValues.class);
    }
    public String encryptTodo(long owner, String record, TodoValues value) {
        return encrypt("todos", owner, record, value);
    }
    public TodoValues decryptTodo(long owner, String record, String value) {
        return decrypt("todos", owner, record, value, TodoValues.class);
    }
    public String encryptBatchHash(long owner, String requestId, String hash) {
        return cipher.encrypt(hash, batchContext(owner, requestId));
    }
    public String decryptBatchHash(long owner, String requestId, String hash) {
        if (hash == null) throw new IllegalStateException("Sensitive batch hash is missing");
        return cipher.decrypt(hash, batchContext(owner, requestId));
    }

    private String encrypt(String table, long owner, String record, Object value) {
        Objects.requireNonNull(value, "value");
        try {
            return cipher.encrypt(json.writeValueAsString(value), context(table, owner, record));
        } catch (JsonProcessingException e) { throw new IllegalStateException("Cannot encode sensitive record", e); }
    }

    private <T> T decrypt(String table, long owner, String record, String value, Class<T> type) {
        if (value == null) throw new IllegalStateException("Sensitive record has not been migrated");
        try {
            T result = json.readValue(cipher.decrypt(value, context(table, owner, record)), type);
            if (result == null) throw new IllegalStateException("Invalid sensitive record");
            return result;
        } catch (JsonProcessingException e) { throw new IllegalStateException("Cannot decode sensitive record", e); }
    }

    private static SensitiveDataCipher.Context context(String table, long owner, String record) {
        return new SensitiveDataCipher.Context(table, "payload", owner, record);
    }

    private static SensitiveDataCipher.Context batchContext(long owner, String record) {
        return new SensitiveDataCipher.Context("event_batch_requests", "payload_hash", owner, record);
    }
}
