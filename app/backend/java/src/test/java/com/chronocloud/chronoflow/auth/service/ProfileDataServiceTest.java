package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import java.net.URI;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import com.chronocloud.chronoflow.auth.service.ProfileDataService;

class ProfileDataServiceTest {
    @Test
    void encryptsFernetAndUsesPythonCompatibleIdentityFingerprint() throws Exception {
        var service = new ProfileDataService();
        ReflectionTestUtils.setField(service, "dataKey", "UNLUb1ju-iH0DdMHEdz6tslo_qngA9X2GZzP0OG49Ko=");
        String token = service.encrypt("张三");
        assertEquals("张三", service.decrypt(token));
        assertNotEquals(token, service.encrypt("张三"));
        assertEquals("bb2e9bb15a006aed66828319b859535c18b046a80c4a4bcfc8af704903e2fa06", service.identityFingerprint("110101199001011234"));
    }
    @Test
    void signsPrivateAvatarWithoutContactingOss() {
        var service = new ProfileDataService();
        ReflectionTestUtils.setField(service, "region", "cn-hangzhou");
        ReflectionTestUtils.setField(service, "endpoint", "");
        ReflectionTestUtils.setField(service, "bucket", "chronoflow-test");
        ReflectionTestUtils.setField(service, "accessKey", "test-key");
        ReflectionTestUtils.setField(service, "accessSecret", "test-secret");
        ReflectionTestUtils.setField(service, "readTtl", 900);
        String url = service.avatarUrl("avatars/users/123/image.jpg");
        assertNotNull(url);
        var uri = URI.create(url);
        assertEquals("https", uri.getScheme());
        assertTrue(uri.getHost().startsWith("chronoflow-test."));
        assertTrue(uri.getPath().endsWith("/avatars/users/123/image.jpg"));
        assertNotNull(uri.getRawQuery());
    }
}
