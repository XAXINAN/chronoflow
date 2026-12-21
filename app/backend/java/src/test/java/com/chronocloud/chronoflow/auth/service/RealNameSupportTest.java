package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class RealNameSupportTest {
    @Test void encryptsFernetAndUsesPythonCompatibleIdentityFingerprint() throws Exception {
        var service = new RealNameSupport();
        ReflectionTestUtils.setField(service, "dataKey", "UNLUb1ju-iH0DdMHEdz6tslo_qngA9X2GZzP0OG49Ko=");
        String token = service.encrypt("张三");
        assertEquals("张三", service.decrypt(token));
        assertNotEquals(token, service.encrypt("张三"));
        assertEquals("bb2e9bb15a006aed66828319b859535c18b046a80c4a4bcfc8af704903e2fa06",
                service.identityFingerprint("110101199001011234"));
    }
}
