package com.chronocloud.chronoflow.fileimport.service;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 解析识别已全交给千问 qwen-doc-turbo（经 Python AI 服务），此处仅校验前置关卡。 */
class ScheduleFileParseServiceTest {

    private final ScheduleFileParseService service = new ScheduleFileParseService();

    @Test void rejectsUnsupportedExtension() {
        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.parse("archive.zip", new byte[] {1, 2, 3}));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, exception.getStatusCode());
    }

    @Test void rejectsOversizedFile() {
        byte[] fake = new byte[(int) ScheduleFileParseService.MAX_FILE_BYTES + 1];
        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.parse("big.xlsx", fake));
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, exception.getStatusCode());
    }

    @Test void rejectsEmptyFile() {
        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
                () -> service.parse("empty.pdf", new byte[0]));
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, exception.getStatusCode());
    }
}
