package com.chronocloud.chronoflow.department.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.io.ByteArrayOutputStream;
import java.util.List;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

class DepartmentImportServiceTest {
    private final DepartmentManagementService management = mock(DepartmentManagementService.class);
    private DepartmentImportService service;

    @BeforeEach
    void setUp() {
        service = new DepartmentImportService(management);
    }

    @Test
    void permissionChangeMidBatchBecomesRowFailureAndRetryIsGuided() throws Exception {
        when(management.createAccount(anyLong(), anyLong(), anyLong(), anyString(), anyString(), anyBoolean()))
                .thenReturn(java.util.Map.of())
                .thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "没有操作该部门的权限"))
                .thenThrow(new DataAccessResourceFailureException("connection reset"));

        var result = service.importMembers(1L, 2L, 3L, file("E1", "E2", "E3"));

        assertEquals(1, result.created());
        assertEquals(2, result.failed());
        assertEquals(List.of(2, 3, 4), result.rows().stream().map(DepartmentImportService.RowResult::row).toList());
        assertEquals("created", result.rows().get(0).status());
        assertEquals("没有操作该部门的权限", result.rows().get(1).reason());
        assertEquals("数据库写入失败，该行已回滚，可重试", result.rows().get(2).reason());
        assertEquals("per_row", result.protocol());
        assertEquals(List.of(2), result.committed_rows());
        assertEquals(List.of(3, 4), result.failed_rows());
        assertTrue(result.retry_guidance().contains("仅重试 failed_rows"));
    }

    @Test
    void duplicateImportReturnsPerRowFailureInsteadOfAborting() throws Exception {
        when(management.createAccount(anyLong(), anyLong(), anyLong(), anyString(), anyString(), anyBoolean()))
                .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "该部门已存在此工号的账号"));

        var result = service.importMembers(1L, 2L, 3L, file("E1", "E2"));

        assertEquals(0, result.created());
        assertEquals(2, result.failed());
        assertEquals(List.of(2, 3), result.failed_rows());
        assertEquals(List.of(), result.committed_rows());
        assertTrue(result.rows().stream().allMatch(row -> "failed".equals(row.status())));
        assertTrue(result.rows().stream().allMatch(row -> "该部门已存在此工号的账号".equals(row.reason())));
    }

    private MockMultipartFile file(String... numbers) throws Exception {
        byte[] bytes;
        try (var workbook = new XSSFWorkbook(); var output = new ByteArrayOutputStream()) {
            var sheet = workbook.createSheet();
            var head = sheet.createRow(0);
            head.createCell(0).setCellValue("工号/学号");
            head.createCell(1).setCellValue("初始密码");
            for (int index = 0; index < numbers.length; index++) {
                var row = sheet.createRow(index + 1);
                row.createCell(0).setCellValue(numbers[index]);
                row.createCell(1).setCellValue("initial-password");
            }
            workbook.write(output);
            bytes = output.toByteArray();
        }
        return new MockMultipartFile("file", "members.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes);
    }
}
