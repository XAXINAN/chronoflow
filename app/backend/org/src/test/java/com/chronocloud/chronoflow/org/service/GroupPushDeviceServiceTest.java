package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushDeviceEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.PushDeviceRequest;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class GroupPushDeviceServiceTest {
    @Test
    void registerNormalizesPlatformAndStoresOnlyHashedIdentityAlongsideToken() {
        GroupMapper mapper = mock(GroupMapper.class);
        GroupPushDeviceService service = new GroupPushDeviceService(mapper);
        String token = "ExponentPushToken[abcdefghijklmnopqrstuv]";

        service.register(7L, new PushDeviceRequest("  " + token + "  ", " Android "));

        ArgumentCaptor<PushDeviceEntity> captor = ArgumentCaptor.forClass(PushDeviceEntity.class);
        verify(mapper).upsertPushDevice(captor.capture());
        PushDeviceEntity saved = captor.getValue();
        assertEquals(7L, saved.userId);
        assertEquals("android", saved.platform);
        assertEquals(token, saved.deviceToken);
        assertEquals(GroupPushDeviceService.tokenHash(token), saved.tokenHash);
        assertEquals(64, saved.tokenHash.length());
    }

    @Test
    void rejectsUnknownPlatformAndMalformedToken() {
        GroupPushDeviceService service = new GroupPushDeviceService(mock(GroupMapper.class));
        assertUnprocessable(() -> service.register(7L,
                new PushDeviceRequest("ExponentPushToken[abcdefghijklmnopqrstuv]", "harmony")));
        assertUnprocessable(() -> service.register(7L,
                new PushDeviceRequest("not-an-expo-token", "android")));
    }

    private static void assertUnprocessable(Runnable action) {
        ApiException exception = assertThrows(ApiException.class, action::run);
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
    }
}
