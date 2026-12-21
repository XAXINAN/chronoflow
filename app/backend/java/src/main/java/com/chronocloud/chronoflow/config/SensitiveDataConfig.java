package com.chronocloud.chronoflow.config;

import com.chronocloud.chronoflow.common.security.SensitiveDataKeys;
import com.chronocloud.chronoflow.common.security.SensitiveDataCipher;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.security.SensitiveRecordCodec;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class SensitiveDataConfig {
    @Bean
    SensitiveDataCipher sensitiveDataCipher(
            @Value("${SENSITIVE_DATA_ACTIVE_KEY:}") String active,
            @Value("${SENSITIVE_DATA_KEYS:}") String keys) {
        return SensitiveDataKeys.fromConfiguration(active, keys);
    }

    @Bean
    SensitiveRecordCodec sensitiveRecordCodec(ObjectMapper json, SensitiveDataCipher cipher) {
        return new SensitiveRecordCodec(cipher, json);
    }

    @Bean
    ContactData contactData(SensitiveDataCipher cipher, @Value("${SENSITIVE_CONTACT_INDEX_KEY:}") String key,
            @Value("${SENSITIVE_DATA_KEYS:}") String encryptionKeys) {
        return new ContactData(cipher, SensitiveDataKeys.contactIndex(key, encryptionKeys));
    }
}
