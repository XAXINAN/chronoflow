package com.chronocloud.chronoflow.department.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * 部门成员批量导入。
 *
 * <p>采用显式的逐行结果协议（{@code protocol=per_row}）：每一行在独立事务中创建，
 * 任何一行失败都不会回滚已创建的行，也不会让整个请求丢失结果。响应包含成功行号
 * （{@code committed_rows}）、失败行号（{@code failed_rows}）与重试指引
 * （{@code retry_guidance}），客户端可据此只重试失败行；重复导入同一文件时已存在的
 * 行会以失败行返回，而不是重复创建。权限在批次开始时校验一次，若批次中途被收回，
 * 受影响的行记录为失败而不是中止整个响应。
 */
@Service
public class DepartmentImportService {
    private static final long MAX_FILE_BYTES=1024*1024;
    private static final int MAX_ROWS=500;
    private static final String PROTOCOL="per_row";
    private static final String RETRY_GUIDANCE="响应按行返回结果；已创建的行不会回滚，请仅重试 failed_rows 中的行。重复导入同一文件时已存在的行会返回失败，不会重复创建。";
    private final DepartmentManagementService management;
    public DepartmentImportService(DepartmentManagementService management) { this.management=management; }
    public record RowResult(int row,String status,String reason) {}
    public record Result(int created,int failed,List<RowResult> rows,String protocol,List<Integer> committed_rows,List<Integer> failed_rows,String retry_guidance) {}
    private record Candidate(int row,String number,String password) {}

    public Result importMembers(long user,long tenant,long department,MultipartFile file) {
        management.requireScope(user,tenant,department,false);
        if (file==null || file.isEmpty() || file.getSize()>MAX_FILE_BYTES || file.getOriginalFilename()==null || !file.getOriginalFilename().toLowerCase(Locale.ROOT).endsWith(".xlsx"))
            throw bad("请上传不超过 1 MB 的 .xlsx 文件");
        List<RowResult> results=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        List<Candidate> candidates=new ArrayList<>();
        try (var stream=file.getInputStream(); var workbook=new XSSFWorkbook(stream)) {
            if (workbook.getNumberOfSheets()!=1) throw bad("文件必须包含一个工作表");
            Sheet sheet=workbook.getSheetAt(0);
            if (sheet.getLastRowNum()>MAX_ROWS) throw bad("最多导入 500 行数据");
            Row header=sheet.getRow(0);
            int numberColumn=findColumn(header,Set.of("工号/学号","学号/工号","工号","学号"));
            int passwordColumn=findColumn(header,Set.of("初始密码"));
            if (numberColumn<0 || passwordColumn<0 || numberColumn==passwordColumn) throw bad("首行须包含工号/学号和初始密码表头");
            for (int index=1;index<=sheet.getLastRowNum();index++) {
                Row row=sheet.getRow(index);
                if (row==null || blank(row.getCell(numberColumn)) && blank(row.getCell(passwordColumn))) continue;
                int line=index+1;
                Cell numberCell=row.getCell(numberColumn), passwordCell=row.getCell(passwordColumn);
                if (!isString(numberCell) || !isString(passwordCell)) {results.add(new RowResult(line,"failed","工号和初始密码须为文本，不能使用公式或数字单元格"));continue;}
                String number=numberCell.getStringCellValue().strip(), password=passwordCell.getStringCellValue();
                if (number.isBlank() || number.length()>40 || password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length>72) {results.add(new RowResult(line,"failed","工号或初始密码为空或长度超限"));continue;}
                if (!seen.add(number)) {results.add(new RowResult(line,"failed","文件中工号重复"));continue;}
                candidates.add(new Candidate(line,number,password));
            }
        } catch (ResponseStatusException ex) {throw ex;}
        catch (IOException | org.apache.poi.openxml4j.exceptions.NotOfficeXmlFileException | org.apache.poi.ooxml.POIXMLException ex) {throw bad("Excel 文件无效或已损坏");}
        if (results.isEmpty() && candidates.isEmpty()) throw bad("文件中没有数据行");
        int created=0;
        List<Integer> committedRows=new ArrayList<>();
        List<Integer> failedRows=new ArrayList<>();
        for (Candidate candidate:candidates) {
            try {
                management.createAccount(user,tenant,department,candidate.number(),candidate.password(),false);
                created++;
                committedRows.add(candidate.row());
                results.add(new RowResult(candidate.row(),"created",""));
            } catch (ResponseStatusException ex) {
                failedRows.add(candidate.row());
                results.add(new RowResult(candidate.row(),"failed",rowReason(ex)));
            } catch (org.springframework.dao.DataAccessException ex) {
                // 每行独立事务；数据库失败只影响该行，已提交的行保持不变并可从响应中识别。
                failedRows.add(candidate.row());
                results.add(new RowResult(candidate.row(),"failed","数据库写入失败，该行已回滚，可重试"));
            }
        }
        results.sort(Comparator.comparingInt(RowResult::row));
        return new Result(created,results.size()-created,results,PROTOCOL,committedRows,failedRows,RETRY_GUIDANCE);
    }
    private String rowReason(ResponseStatusException ex) {
        String reason=ex.getReason();
        if (reason==null || reason.isBlank()) return "该行创建失败，请重试或联系管理员";
        return reason;
    }
    private int findColumn(Row row,Set<String> names) {
        if (row==null) return -1;
        int found=-1;
        for (Cell cell:row) if (isString(cell) && names.contains(cell.getStringCellValue().strip())) {if(found>=0) throw bad("表头重复");found=cell.getColumnIndex();}
        return found;
    }
    private boolean isString(Cell cell) {return cell!=null && cell.getCellType()==CellType.STRING;}
    private boolean blank(Cell cell) {return cell==null || cell.getCellType()==CellType.BLANK || (isString(cell) && cell.getStringCellValue().isBlank());}
    private ResponseStatusException bad(String message) {return new ResponseStatusException(HttpStatus.BAD_REQUEST,message);}
}
