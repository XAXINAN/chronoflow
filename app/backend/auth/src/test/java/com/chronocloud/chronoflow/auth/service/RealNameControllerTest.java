package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.service.RealNameService;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class RealNameControllerTest {
    @Test void validatesDateAndChecksum() {
        assertTrue(RealNameService.validId("11010519491231002X"));
        assertFalse(RealNameService.validId("110105194912310021"));
        assertFalse(RealNameService.validId("11010519490230002X"));
        assertFalse(RealNameService.validId("invalid"));
    }
}
