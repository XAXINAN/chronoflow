package com.chronocloud.chronoflow.config;

import com.fasterxml.jackson.core.StreamReadConstraints;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 放宽 Jackson 字符串长度上限，以支持 base64 直传的大文件（/schedule/file/parseBase64）。
 * Jackson 2.15+ 默认单字符串上限 20MB，大文件 base64 会超限导致 400。
 */
@Configuration
public class JacksonConfig {
    @Bean
    public Jackson2ObjectMapperBuilderCustomizer largeStringCustomizer() {
        return builder -> builder.postConfigurer(objectMapper ->
                objectMapper.getFactory().setStreamReadConstraints(
                        StreamReadConstraints.builder().maxStringLength(300_000_000).build()));
    }
}
