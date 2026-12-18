package com.chronocloud.chronoflow;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"APP_ENV=development", "DEV_OTP=123456", "SMS_PROVIDER=", "ALIYUN_SMS_ACCESS_KEY_ID=",
                "ALIYUN_SMS_ACCESS_KEY_SECRET=", "ALIYUN_SMS_SIGN_NAME=", "ALIYUN_SMS_TEMPLATE_CODE=",
                "MAIL_PROVIDER=", "ALIYUN_DM_ACCESS_KEY_ID=", "ALIYUN_DM_ACCESS_KEY_SECRET=",
                "ALIYUN_DM_ACCOUNT_NAME=", "ALIYUN_DM_FROM_ALIAS=", "EMAIL_SMTP_HOST=",
                "EMAIL_SMTP_USERNAME=", "EMAIL_SMTP_PASSWORD=", "EMAIL_FROM=",
                "OSS_ACCESS_KEY_ID=", "OSS_ACCESS_KEY_SECRET=", "ALIYUN_CLOUDAUTH_ACCESS_KEY_ID=",
                "ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET=", "REALNAME_DATA_KEY=UNLUb1ju-iH0DdMHEdz6tslo_qngA9X2GZzP0OG49Ko=",
                "chronoflow.retention.enabled=true", "chronoflow.retention.batch-size=2"})
class BusinessApiIntegrationTest {
    private static final String JWT_SECRET = "test-only-jwt-secret-for-postgresql-contracts";

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:17-alpine")
            .withDatabaseName("chronoflow_test")
            .withUsername("chronoflow_test")
            .withPassword("chronoflow_test")
            .withInitScript("schema.sql");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("chronoflow.jwt-secret", () -> JWT_SECRET);
    }

    @LocalServerPort
    int port;

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired com.chronocloud.chronoflow.todo.mapper.TodoMapper todoMapper;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactionManager;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AvatarMapper avatarRepository;
    @Autowired com.chronocloud.chronoflow.auth.mapper.RealNameMapper realNameRepository;
    @Autowired JwtEncoder jwtEncoder;
    @Autowired JwtDecoder jwtDecoder;
    @Autowired ObjectMapper objectMapper;
    @Autowired com.chronocloud.chronoflow.auth.service.UserTokenVersions userTokenVersions;
    @Autowired com.chronocloud.chronoflow.auth.service.AdminTokenVersions adminTokenVersions;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AuthMapper authMapper;
    @Autowired com.chronocloud.chronoflow.auth.mapper.AvatarCleanupMapper avatarCleanups;
    @Value("${chronoflow.jwt-secret}") String configuredSecret;

    @BeforeEach
    void clearRows() {
        jdbc.update("DELETE FROM tenant_admin_persons");
        jdbc.update("DELETE FROM tenant_administrator_identities");
        jdbc.update("DELETE FROM sms_outbox");
        jdbc.update("DELETE FROM claim_rate_limits");
        jdbc.update("DELETE FROM organization_notifications");
        jdbc.update("DELETE FROM department_password_attempts");
        jdbc.update("DELETE FROM user_login_passwords");
        jdbc.update("DELETE FROM organization_feedback");
        jdbc.update("DELETE FROM organization_todo_completions");
        jdbc.update("DELETE FROM organization_content_audiences");
        jdbc.update("DELETE FROM organization_content");
        jdbc.update("DELETE FROM department_audits");
        jdbc.update("DELETE FROM department_accounts");
        jdbc.update("DELETE FROM audit_logs");
        jdbc.update("DELETE FROM join_requests");
        jdbc.update("DELETE FROM tenant_person_roles");
        jdbc.update("DELETE FROM organization_memberships");
        jdbc.update("DELETE FROM tenant_persons");
        jdbc.update("DELETE FROM organizations");
        jdbc.update("DELETE FROM admin_accounts");
        jdbc.update("DELETE FROM tenants");
        jdbc.update("DELETE FROM avatar_upload_intents");
        jdbc.update("DELETE FROM avatar_object_cleanups");
        jdbc.update("DELETE FROM email_bindings");
        jdbc.update("DELETE FROM real_name_verifications");
        jdbc.update("DELETE FROM attachment_object_cleanups");
        jdbc.update("DELETE FROM attachment_upload_intents");
        jdbc.update("DELETE FROM attachments");
        jdbc.update("DELETE FROM todos");
        jdbc.update("DELETE FROM events");
        jdbc.update("DELETE FROM revoked_user_tokens");
        jdbc.update("DELETE FROM verification_challenges");
        jdbc.update("DELETE FROM verification_sends");
        jdbc.update("DELETE FROM users");
    }

    @Autowired com.chronocloud.chronoflow.department.service.DepartmentClaimService departmentClaims;

    @Test
    void departmentClaimsLockAfterFiveFailuresAndEnforcePersonBinding() {
        long first = createUser("13800139881");
        long second = createUser("13800139882");
        long tenant = jdbc.queryForObject("INSERT INTO tenants(name,slug,code) VALUES ('claim test','claim-test','CLAIM') RETURNING id", Long.class);
        long person = jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?, 'E1', 'person') RETURNING id", Long.class, tenant);
        long d1 = jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?, 'one') RETURNING id", Long.class, tenant);
        long d2 = jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?, 'two') RETURNING id", Long.class, tenant);
        String hash = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode("secret");
        jdbc.update("INSERT INTO department_accounts(tenant_id,department_id,person_id,password_hash,password_expires_at) VALUES (?,?,?,?,now()+interval '7 days'), (?,?,?,?,now()+interval '7 days')", tenant,d1,person,hash,tenant,d2,person,hash);
        for (int i=0; i<5; i++) assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(first,"CLAIM",d1,"E1","wrong"));
        assertNotNull(jdbc.queryForObject("SELECT locked_until FROM department_accounts WHERE department_id=?", OffsetDateTime.class,d1));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(first,"CLAIM",d1,"E1","secret"));
        claim(first,"CLAIM",d2,"E1","secret");
        jdbc.update("UPDATE department_accounts SET locked_until=now()-interval '1 second' WHERE department_id=?",d1);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(second,"CLAIM",d1,"E1","secret"));
        claim(first,"CLAIM",d1,"E1","secret");
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM department_accounts WHERE user_id=? AND status='active' AND password_hash IS NULL", Integer.class, first));
    }

    @Autowired com.chronocloud.chronoflow.department.service.DepartmentManagementService departmentManagement;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentUnbindService departmentUnbind;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentRoleService departmentRoles;
    @Autowired com.chronocloud.chronoflow.department.service.OrganizationContentService organizationContent;
    @Autowired com.chronocloud.chronoflow.department.service.OrganizationFeedbackService organizationFeedback;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentAccountActionService accountActions;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentImportService memberImport;
    @Autowired com.chronocloud.chronoflow.department.service.PersonalPasswordService personalPassword;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentTreeService departmentTree;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentRecoveryService departmentRecovery;
    @Autowired com.chronocloud.chronoflow.department.service.DepartmentAuditService departmentAudit;
    @Autowired com.chronocloud.chronoflow.department.service.OrganizationCancellationService organizationCancellation;

    @Test
    void concurrentClaimsForSameOrganizationNumberHaveOnlyOneOwner() throws Exception {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139791"), first=createUser("13800139792"), second=createUser("13800139793");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Concurrent org","Root","ROOT","password");
        long tenant=((Number)org.get("tenant_id")).longValue(),root=((Number)org.get("department_key")).longValue();String code=(String)org.get("organization_id");
        claim(manager,code,root,"ROOT","password");
        long child=((Number)departmentManagement.createDepartment(manager,tenant,root,"Child","OTHER","password").get("department_key")).longValue();
        departmentManagement.createAccount(manager,tenant,root,"SHARED","secret",false);
        departmentManagement.createAccount(manager,tenant,child,"SHARED","secret",false);
        var ready=new CountDownLatch(2);var start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)) {
            var a=executor.submit(() -> {ready.countDown();start.await();try {claim(first,code,root,"SHARED","secret");return true;}catch(org.springframework.web.server.ResponseStatusException ex){return false;}});
            var b=executor.submit(() -> {ready.countDown();start.await();try {claim(second,code,child,"SHARED","secret");return true;}catch(org.springframework.web.server.ResponseStatusException ex){return false;}});
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();
            assertNotEquals(a.get(10,TimeUnit.SECONDS),b.get(10,TimeUnit.SECONDS));
        }
        assertEquals(1,jdbc.queryForObject("SELECT count(DISTINCT a.user_id) FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id WHERE p.tenant_id=? AND p.personnel_number='SHARED'",Integer.class,tenant));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_accounts a JOIN tenant_persons p ON p.id=a.person_id WHERE p.tenant_id=? AND p.personnel_number='SHARED' AND a.status='active'",Integer.class,tenant));
    }

    @Test
    void independentDepartmentClaimsSupportMultipleOrganizationsAndPreserveOtherIdentity() {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139781"), member=createUser("13800139782"), other=createUser("13800139783");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var a=createLegacyOrganization(platform,"Identity A","Root","ROOT","password");
        var b=createLegacyOrganization(platform,"Identity B","Root","ROOT","password");
        long ta=((Number)a.get("tenant_id")).longValue(),tb=((Number)b.get("tenant_id")).longValue(),da=((Number)a.get("department_key")).longValue(),db=((Number)b.get("department_key")).longValue();
        String ca=(String)a.get("organization_id"),cb=(String)b.get("organization_id");
        claim(manager,ca,da,"ROOT","password");claim(manager,cb,db,"ROOT","password");
        assertEquals(a.get("department_id"),b.get("department_id"));
        assertNotEquals(da,db);
        long child=((Number)departmentManagement.createDepartment(manager,ta,da,"Child","C","password").get("department_key")).longValue();
        departmentManagement.createAccount(manager,ta,da,"E1","one",false);departmentManagement.createAccount(manager,ta,child,"E1","two",false);departmentManagement.createAccount(manager,tb,db,"E1","three",false);
        claim(member,ca,da,"E1","one");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(other,ca,child,"E1","two"));
        claim(member,ca,child,"E1","two");claim(member,cb,db,"E1","three");
        assertEquals(3,departmentClaims.identities(member).size());
        assertEquals(java.util.Set.of(ta,tb),departmentClaims.identities(member).stream().map(com.chronocloud.chronoflow.department.mapper.DepartmentClaimMapper.Identity::tenantId).collect(java.util.stream.Collectors.toSet()));
        long first=jdbc.queryForObject("SELECT id FROM department_accounts WHERE user_id=? AND department_id=?",Long.class,member,da);
        departmentUnbind.requestCode(member,first,"127.0.0.19");departmentUnbind.unbind(member,first,"123456");
        assertEquals(2,departmentClaims.identities(member).size());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_accounts WHERE user_id=? AND tenant_id=? AND status='active'",Integer.class,member,tb));
    }

    @Test
    void departmentManagementAppliesScopeAndHighRiskPermissions() {
        long adminId = jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,disabled) VALUES ('platform-dept-test','hash','super_admin',false) RETURNING id",Long.class);
        var platform = new com.chronocloud.chronoflow.auth.security.AdminPrincipal(adminId,null,"super_admin","platform-dept-test");
        long primaryUser = createUser("13800139871"), otherUser = createUser("13800139872");
        var created = createLegacyOrganization(platform,"Example organization","Root","P1","password");
        long tenant = ((Number) created.get("tenant_id")).longValue(), root = ((Number) created.get("department_key")).longValue();
        String code = (String) created.get("organization_id");
        claim(primaryUser,code,root,"P1","password");
        var child = departmentManagement.createDepartment(primaryUser,tenant,root,"Child","P2","password");
        long childId = ((Number) child.get("department_key")).longValue();
        departmentManagement.createAccount(primaryUser,tenant,childId,"P3","password",true);
        claim(otherUser,code,childId,"P3","password");
        assertEquals(2, departmentManagement.managed(primaryUser).size());
        assertEquals(1, departmentManagement.managed(otherUser).size());
        assertFalse(departmentManagement.managed(otherUser).getFirst().highRisk());
        departmentManagement.createAccount(otherUser,tenant,childId,"P4","password",false);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(otherUser,tenant,childId,"P5","password",true));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(otherUser,tenant,root,"P5","password",false));
        assertEquals(6,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE tenant_id=?",Integer.class,tenant));
        long otherAccount = jdbc.queryForObject("SELECT id FROM department_accounts WHERE user_id=?",Long.class,otherUser);
        long primaryAccount = jdbc.queryForObject("SELECT id FROM department_accounts WHERE user_id=?",Long.class,primaryUser);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentUnbind.requestCode(primaryUser,primaryAccount,"127.0.0.1"));
        // 需求 7.1：管理员自行解绑前须先完成主管理员交接。
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentUnbind.requestCode(otherUser,otherAccount,"127.0.0.1"));
        departmentRoles.setAdministrator(primaryUser,tenant,childId,otherAccount,false);
        departmentUnbind.requestCode(otherUser,otherAccount,"127.0.0.1");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentUnbind.unbind(otherUser,otherAccount,"wrong"));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE target_id=? AND action='account.unbind_self' AND result='failure'",Integer.class,otherAccount));
        departmentUnbind.unbind(otherUser,otherAccount,"123456");
        assertTrue(departmentManagement.managed(otherUser).isEmpty());
        assertEquals("pending",jdbc.queryForObject("SELECT status FROM department_accounts WHERE id=?",String.class,otherAccount));
        var newAdmin = departmentManagement.createAccount(primaryUser,tenant,root,"P6","password",true);
        long successor=((Number)newAdmin.get("account_id")).longValue();
        claim(otherUser,code,root,"P6","password");
        departmentRoles.requestTransfer(primaryUser,tenant,root,successor,"127.0.0.2");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRoles.transfer(primaryUser,tenant,root,successor,"wrong"));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE tenant_id=? AND action='primary.transfer' AND result='failure'",Integer.class,tenant));
        departmentRoles.transfer(primaryUser,tenant,root,successor,"123456");
        assertEquals("primary",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,successor));
        assertEquals(2,jdbc.queryForObject("SELECT count(*) FROM organization_notifications WHERE tenant_id=? AND user_id IN (?,?)",Integer.class,tenant,primaryUser,otherUser));
        assertEquals("admin",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,primaryAccount));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(primaryUser,tenant,root,"P7","password",true));
        departmentRoles.setAdministrator(otherUser,tenant,root,primaryAccount,false);
        assertTrue(departmentManagement.managed(primaryUser).isEmpty());
    }

    @Test
    void organizationContentRequiresAllAudiencePermissionsAndTracksIndividualCompletion() throws Exception {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139851"), member=createUser("13800139852"), outsider=createUser("13800139853");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Content org","Root","M","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();
        String code=(String)org.get("organization_id");
        claim(manager,code,root,"M","password");
        long child=((Number)departmentManagement.createDepartment(manager,tenant,root,"Child","C","password").get("department_key")).longValue();
        departmentManagement.createAccount(manager,tenant,child,"MEMBER","password",false);
        claim(member,code,child,"MEMBER","password");
        var draft=new com.chronocloud.chronoflow.department.service.OrganizationContentService.Draft("todo","Shared task","details",null,List.of(root,child));
        long id=organizationContent.create(manager,tenant,draft);
        assertEquals(1,organizationContent.visible(member).size());
        String memberToken=token(member,null,Instant.now().plusSeconds(3600),true);
        var mobileContent=get("/me/organization-content",memberToken);
        assertEquals(HttpStatus.OK,mobileContent.getStatusCode());
        assertEquals("Content org",json(mobileContent).get(0).get("organizationName").asText());
        var mobileCompletion=send(HttpMethod.PUT,"/me/organization-content/"+id+"/completion",Map.of("completed",true),memberToken);
        assertEquals(HttpStatus.OK,mobileCompletion.getStatusCode());
        String adminToken=token(manager,null,Instant.now().plusSeconds(3600),true);
        var adminContent=get("/department-admin/organizations/"+tenant+"/content",adminToken);
        assertEquals(HttpStatus.OK,adminContent.getStatusCode());
        assertEquals(2,json(adminContent).get(0).get("departmentIds").size());
        assertTrue(organizationContent.visible(outsider).isEmpty());
        organizationContent.completion(member,id,true);
        assertTrue(organizationContent.visible(member).getFirst().completed());
        assertFalse(organizationContent.visible(manager).getFirst().completed());
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationContent.completion(outsider,id,true));
        long childAdmin=createUser("13800139854");
        departmentManagement.createAccount(manager,tenant,child,"ADMIN","password",true);
        claim(childAdmin,code,child,"ADMIN","password");
        assertTrue(organizationContent.managed(childAdmin,tenant).isEmpty());
        var childOnly=new com.chronocloud.chronoflow.department.service.OrganizationContentService.Draft("todo","taken","",null,List.of(child));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationContent.update(childAdmin,tenant,id,childOnly));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationContent.create(childAdmin,tenant,draft));
        long memberAccount=jdbc.queryForObject("SELECT id FROM department_accounts WHERE user_id=?",Long.class,member);
        long feedbackId=organizationFeedback.create(member,memberAccount,"需要帮助");
        assertEquals(1,organizationFeedback.list(childAdmin,tenant).size());
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationFeedback.list(outsider,tenant));
        organizationFeedback.resolve(childAdmin,tenant,feedbackId,"已处理");
        assertEquals("resolved",organizationFeedback.list(manager,tenant).getFirst().status());
        departmentUnbind.requestCode(member,memberAccount,"127.0.0.4");
        departmentUnbind.unbind(member,memberAccount,"123456");
        assertTrue(organizationContent.visible(member).isEmpty());
        assertEquals(1,organizationFeedback.list(manager,tenant).size());
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationFeedback.create(member,memberAccount,"再次反馈"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationContent.completion(member,id,false));
        long childAdminAccount=jdbc.queryForObject("SELECT id FROM department_accounts WHERE user_id=?",Long.class,childAdmin);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> accountActions.request(childAdmin,tenant,child,childAdminAccount,"unbind","127.0.0.5"));
        accountActions.request(childAdmin,tenant,child,memberAccount,"reset","127.0.0.5");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> accountActions.execute(childAdmin,tenant,child,memberAccount,"reset","wrong","newpassword"));
        accountActions.execute(childAdmin,tenant,child,memberAccount,"reset","123456","newpassword");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(member,code,child,"MEMBER","password"));
        claim(member,code,child,"MEMBER","newpassword");
        accountActions.request(childAdmin,tenant,child,memberAccount,"unbind","127.0.0.6");
        accountActions.execute(childAdmin,tenant,child,memberAccount,"unbind","123456",null);
        assertTrue(organizationContent.visible(member).isEmpty());
    }

    @Test
    void excelImportCreatesValidRowsWithoutExposingPasswords() throws Exception {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139841"), outsider=createUser("13800139842");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Import org","Root","MANAGER","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();
        String code=(String)org.get("organization_id");
        claim(manager,code,root,"MANAGER","password");
        departmentManagement.createAccount(manager,tenant,root,"EXISTS","secret",false);
        byte[] bytes;
        try (var workbook=new org.apache.poi.xssf.usermodel.XSSFWorkbook(); var output=new java.io.ByteArrayOutputStream()) {
            var sheet=workbook.createSheet();
            var head=sheet.createRow(0); head.createCell(0).setCellValue("工号/学号");head.createCell(1).setCellValue("初始密码");
            var row=sheet.createRow(1);row.createCell(0).setCellValue("001");row.createCell(1).setCellValue("secret-value");
            row=sheet.createRow(2);row.createCell(0).setCellValue("EXISTS");row.createCell(1).setCellValue("secret-value");
            row=sheet.createRow(3);row.createCell(0).setCellValue("001");row.createCell(1).setCellValue("secret-value");
            row=sheet.createRow(4);row.createCell(0).setCellValue(123);row.createCell(1).setCellValue("secret-value");
            workbook.write(output);bytes=output.toByteArray();
        }
        var file=new org.springframework.mock.web.MockMultipartFile("file","members.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",bytes);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> memberImport.importMembers(outsider,tenant,root,file));
        var result=memberImport.importMembers(manager,tenant,root,file);
        assertEquals(1,result.created());assertEquals(3,result.failed());assertEquals(List.of(2,3,4,5),result.rows().stream().map(r -> r.row()).toList());
        assertFalse(objectMapper.writeValueAsString(result).contains("secret-value"));
        claim(outsider,code,root,"001","secret-value");
        assertEquals("active",jdbc.queryForObject("SELECT status FROM department_accounts WHERE user_id=?",String.class,outsider));
    }

    @Test
    void departmentPasswordLoginRequiresSmsSetupAndLocksRepeatedFailures() throws Exception {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139831"), member=createUser("13800139832");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Password org","Root","P","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();
        claim(manager,(String)org.get("organization_id"),root,"P","password");
        personalPassword.requestCode(manager,"127.0.0.7");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> personalPassword.setPassword(manager,"wrong","my-long-password"));
        personalPassword.setPassword(manager,"123456","my-long-password");
        var response=postOnce("/auth/department-admin/password",Map.of("phone","13800139831","password","my-long-password"));
        assertEquals(HttpStatus.OK,response.getStatusCode(),response.getBody());
        assertEquals(HttpStatus.OK,get("/department-admin/departments",json(response).get("access_token").asText()).getStatusCode());
        for(int i=0;i<5;i++) assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> personalPassword.authenticate("13800139831","bad","127.0.0.8"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> personalPassword.authenticate("13800139831","my-long-password","127.0.0.8"));
        assertNotNull(jdbc.queryForObject("SELECT locked_until FROM user_login_passwords WHERE user_id=?",OffsetDateTime.class,manager));
        personalPassword.requestCode(member,"127.0.0.9");
        personalPassword.setPassword(member,"123456","my-long-password");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> personalPassword.authenticate("13800139832","my-long-password","127.0.0.10"));
        var ordinary = postOnce("/auth/password", Map.of("phone", "13800139832", "password", "my-long-password", "age_confirmed", true, "legal_policy_version", "2026-01"));
        assertEquals(HttpStatus.OK, ordinary.getStatusCode(), ordinary.getBody());
        String ordinaryToken = json(ordinary).get("access_token").asText();
        assertEquals(HttpStatus.OK, get("/auth/me", ordinaryToken).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, postOnce("/auth/password", Map.of("phone", "13800139832", "password", "wrong-password", "age_confirmed", true, "legal_policy_version", "2026-01")).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, postOnce("/auth/password", Map.of("phone", "13800139832", "password", "my-long-password", "age_confirmed", false, "legal_policy_version", "2026-01")).getStatusCode());
        personalPassword.requestCode(member,"127.0.0.9");
        personalPassword.setPassword(member,"123456","new-long-password");
        assertEquals(HttpStatus.UNAUTHORIZED, get("/auth/me", ordinaryToken).getStatusCode());

    }

    @Test
    void departmentRecoveryAndTreeChangesEnforceAuthorityAndPreserveHistory() {
        long platformId=createAdmin("super_admin",null), rootUser=createUser("13800139821"), childAdmin=createUser("13800139822"), member=createUser("13800139823");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Tree org","Root","ROOT","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue(); String code=(String)org.get("organization_id");
        claim(rootUser,code,root,"ROOT","password");
        long child=((Number)departmentManagement.createDepartment(rootUser,tenant,root,"Child","PRIMARY","password").get("department_key")).longValue();
        long sibling=((Number)departmentManagement.createDepartment(rootUser,tenant,root,"Sibling","S","password").get("department_key")).longValue();
        long grandchild=((Number)departmentManagement.createDepartment(rootUser,tenant,child,"Grandchild","G","password").get("department_key")).longValue();
        long next=((Number)departmentManagement.createAccount(rootUser,tenant,child,"NEXT","password",true).get("account_id")).longValue();
        claim(childAdmin,code,child,"NEXT","password");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRecovery.request(childAdmin,tenant,child,next,"主管理员离职","127.0.0.11"));
        departmentRecovery.request(rootUser,tenant,child,next,"主管理员离职","127.0.0.11");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRecovery.recover(rootUser,tenant,child,next,"更改原因","123456",true));
        departmentRecovery.recover(rootUser,tenant,child,next,"主管理员离职","123456",true);
        assertEquals("primary",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,next));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE action='primary.recover' AND detail->>'reason'='主管理员离职'",Integer.class));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentTree.move(rootUser,tenant,child,grandchild,true));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentTree.move(childAdmin,tenant,child,sibling,true));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentTree.delete(rootUser,tenant,child,true));
        departmentTree.move(rootUser,tenant,grandchild,sibling,true);
        assertEquals(sibling,jdbc.queryForObject("SELECT parent_id FROM organizations WHERE id=?",Long.class,grandchild));
        departmentManagement.createAccount(rootUser,tenant,child,"MEMBER","password",false);
        claim(member,code,child,"MEMBER","password");
        long item=organizationContent.create(rootUser,tenant,new com.chronocloud.chronoflow.department.service.OrganizationContentService.Draft("todo","Child task",null,null,List.of(child,sibling)));
        assertEquals(1,organizationContent.visible(member).size());
        departmentTree.delete(rootUser,tenant,child,true);
        assertTrue(organizationContent.visible(member).isEmpty());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM department_accounts WHERE department_id=? AND user_id IS NOT NULL",Integer.class,child));
        assertEquals(List.of(sibling),jdbc.queryForList("SELECT department_id FROM organization_content_audiences WHERE content_id=?",Long.class,item));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE department_id=? AND action='department.delete'",Integer.class,child));
        assertTrue(departmentAudit.forManager(rootUser,tenant).stream().anyMatch(a -> a.departmentId()==child && a.action().equals("department.delete")));
        assertTrue(departmentAudit.forPlatform(platform,code).stream().anyMatch(a -> a.departmentId()==child && a.action().equals("department.delete")));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentAudit.forManager(member,tenant));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentTree.delete(rootUser,tenant,root,true));
    }

    @Test
    void platformCanRecoverRootOnlyAfterSuccessorClaims() {
        long platformId=createAdmin("super_admin",null), successorUser=createUser("13800139811");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Recovery org","Root","OLD","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();String code=(String)org.get("organization_id");
        assertNotNull(departmentRecovery.rootDetails(platform,code).get("root"));
        long successor=departmentRecovery.createRootAdministrator(platform,tenant,root,"NEW","password","原主管理员无法登录",true);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRecovery.recoverRoot(platform,tenant,root,successor,"原主管理员无法登录",true));
        claim(successorUser,code,root,"NEW","password");
        departmentRecovery.recoverRoot(platform,tenant,root,successor,"原主管理员无法登录",true);
        assertEquals("primary",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,successor));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM department_audits WHERE action='primary.recover' AND actor_admin_id=?",Integer.class,platformId));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM organization_notifications WHERE user_id=?",Integer.class,successorUser));
        long child=((Number)departmentManagement.createDepartment(successorUser,tenant,root,"Child","C","password").get("department_key")).longValue();
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRecovery.recoverRoot(platform,tenant,child,successor,"非法恢复",true));
    }

    @Test
    void accountRevocationAndOrganizationCancellationDoNotAffectOtherIdentities() {
        long platformId=createAdmin("super_admin",null), manager=createUser("13800139801"), member=createUser("13800139802");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var a=createLegacyOrganization(platform,"Cancel A","Root A","ROOT","password");
        var b=createLegacyOrganization(platform,"Cancel B","Root B","ROOT","password");
        long tenantA=((Number)a.get("tenant_id")).longValue(),rootA=((Number)a.get("department_key")).longValue(),rootB=((Number)b.get("department_key")).longValue();
        claim(manager,(String)a.get("organization_id"),rootA,"ROOT","password");
        claim(manager,(String)b.get("organization_id"),rootB,"ROOT","password");
        long account=((Number)departmentManagement.createAccount(manager,tenantA,rootA,"MEMBER","password",false).get("account_id")).longValue();
        claim(member,(String)a.get("organization_id"),rootA,"MEMBER","password");
        long event=organizationContent.create(manager,tenantA,new com.chronocloud.chronoflow.department.service.OrganizationContentService.Draft("todo","Task",null,null,List.of(rootA)));
        accountActions.request(manager,tenantA,rootA,account,"revoke","127.0.0.17");
        accountActions.execute(manager,tenantA,rootA,account,"revoke","123456",null);
        assertTrue(organizationContent.visible(member).isEmpty());
        assertEquals("revoked",jdbc.queryForObject("SELECT status FROM department_accounts WHERE id=?",String.class,account));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(member,(String)a.get("organization_id"),rootA,"MEMBER","password"));
        long recreated=((Number)departmentManagement.createAccount(manager,tenantA,rootA,"MEMBER","new-password",false).get("account_id")).longValue();
        assertEquals(account,recreated);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> claim(member,(String)a.get("organization_id"),rootA,"MEMBER","password"));
        claim(member,(String)a.get("organization_id"),rootA,"MEMBER","new-password");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(manager,tenantA,rootA,"MEMBER","duplicate",false));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> organizationCancellation.cancel(null,(String)a.get("organization_id"),"test",true));
        organizationCancellation.cancel(platform,(String)a.get("organization_id"),"组织关闭",true);
        assertEquals(1,departmentManagement.managed(manager).size());
        assertEquals(rootB,departmentManagement.managed(manager).getFirst().id());
        assertTrue(organizationContent.visible(manager).stream().noneMatch(c -> c.id()==event));
        assertTrue(departmentAudit.forPlatform(platform,(String)a.get("organization_id")).stream().anyMatch(x -> x.action().equals("organization.cancel")));
        assertNotNull(jdbc.queryForObject("SELECT cancelled_at FROM tenants WHERE id=?",OffsetDateTime.class,tenantA));
        // 注销后组织内容失效、可见范围清空，原管理员收到站内通知；另一组织身份不受影响。
        assertTrue(jdbc.queryForObject("SELECT deleted FROM organization_content WHERE id=?",Boolean.class,event));
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM organization_content_audiences WHERE tenant_id=?",Integer.class,tenantA));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM organization_notifications WHERE tenant_id=? AND user_id=? AND message LIKE '%已由平台管理员注销%'",Integer.class,tenantA,manager));
        assertEquals(1,departmentManagement.managed(manager).size());
        assertEquals(0,departmentClaims.identities(member).size());
    }

    @Test
    void tenantAdministratorClaimsIdentityAndManagesOnlyTheirTenant() throws Exception {
        long platformId=createAdmin("super_admin",null), managerId=createUser("13800139771"), departmentAdminId=createUser("13800139772"), outsiderId=createUser("13800139773");
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true), manager=token(managerId,null,Instant.now().plusSeconds(3600),true), departmentAdmin=token(departmentAdminId,null,Instant.now().plusSeconds(3600),true), outsider=token(outsiderId,null,Instant.now().plusSeconds(3600),true);
        var created=postAs("/platform/tenants",Map.of("name","HTTP tenant"),platform);
        assertEquals(HttpStatus.OK,created.getStatusCode(),created.getBody());
        long tenant=json(created).path("id").asLong(); String code=json(created).path("code").asText();
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM organizations WHERE tenant_id=?",Integer.class,tenant));
        assertTrue(json(created).path("department_model").asBoolean());
        String rootPath="/department-admin/organizations/"+tenant+"/departments";
        assertEquals(HttpStatus.FORBIDDEN,postAs(rootPath,Map.of("name","first","personnel_number","D1","initial_password","initial"),manager).getStatusCode());
        var createdAdmin=postAs("/platform/tenants/"+tenant+"/claimable-administrators",Map.of("personnel_number","TA","initial_password","initial"),platform);
        assertEquals(HttpStatus.OK,createdAdmin.getStatusCode(),createdAdmin.getBody());
        long adminId=json(createdAdmin).path("id").asLong();
        Map<String,Object> claim=Map.of("tenant_code",code,"personnel_number","TA","password","initial");
        assertEquals(HttpStatus.OK,postAs("/me/tenant-administrators/claim",claim,manager).getStatusCode());
        assertEquals(1,json(get("/me/tenant-administrators",manager)).size());
        assertEquals(0,json(get("/department-admin/departments",manager)).size());
        assertEquals(200,get("/department-admin/organizations/"+tenant+"/content",manager).getStatusCode().value());
        assertEquals(200,get("/department-admin/organizations/"+tenant+"/feedback",manager).getStatusCode().value());
        assertEquals(200,get("/department-admin/organizations/"+tenant+"/audit",manager).getStatusCode().value());
        assertEquals(200,post("/auth/department-admin/request-code",Map.of("phone","13800139771")).getStatusCode().value());
        assertEquals(200,post("/auth/department-admin/verify",Map.of("phone","13800139771","code","123456")).getStatusCode().value());
        assertEquals(HttpStatus.UNAUTHORIZED,postAs("/me/tenant-administrators/claim",claim,outsider).getStatusCode());
        var first=postAs(rootPath,Map.of("name","first","personnel_number","D1","initial_password","initial"),manager);
        var second=postAs(rootPath,Map.of("name","second","personnel_number","D2","initial_password","initial"),manager);
        assertEquals(HttpStatus.OK,first.getStatusCode(),first.getBody()); assertEquals(HttpStatus.OK,second.getStatusCode(),second.getBody());
        long firstKey=json(first).path("department_key").asLong(), publicId=json(first).path("department_id").asLong(),secondKey=json(second).path("department_key").asLong();
        assertEquals(2,json(get("/department-admin/departments",manager)).size());
        assertEquals(403,get("/platform/organization-recovery/"+code,platform).getStatusCode().value());
        assertEquals(403,postAs("/platform/organizations/"+tenant+"/departments/"+firstKey+"/recovery-admin",Map.of("personnel_number","X","initial_password","initial","reason","恢复","confirmed",true),platform).getStatusCode().value());
        assertEquals(HttpStatus.OK,postAs("/me/department-accounts/claim",Map.of("organization_id",code,"department_id",publicId,"personnel_number","D1","password","initial"),departmentAdmin).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,get("/department-admin/organizations/"+tenant+"/departments/"+secondKey+"/accounts",departmentAdmin).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,postAs(rootPath,Map.of("name","third","personnel_number","D3","initial_password","initial"),departmentAdmin).getStatusCode());
        assertEquals(HttpStatus.OK,get("/department-admin/organizations/"+tenant+"/departments/"+firstKey+"/accounts",departmentAdmin).getStatusCode());
        String contentPath="/department-admin/organizations/"+tenant+"/content";
        var content=postAs(contentPath,Map.of("kind","todo","title","whole tenant","department_ids",List.of(firstKey,secondKey)),manager);
        assertEquals(200,content.getStatusCode().value(),content.getBody());
        assertEquals(1,json(get(contentPath,manager)).size());
        assertEquals(0,json(get(contentPath,departmentAdmin)).size());
        String moveFirst="/department-admin/organizations/"+tenant+"/departments/"+firstKey+"/move";
        assertEquals(200,postAs(moveFirst,Map.of("parent_id",secondKey,"confirmed",true),manager).getStatusCode().value());
        assertEquals(409,postAs(moveFirst,Map.of("parent_id",0,"confirmed",true),departmentAdmin).getStatusCode().value());
        assertEquals(200,postAs(moveFirst,Map.of("parent_id",0,"confirmed",true),manager).getStatusCode().value());
        assertNull(jdbc.queryForObject("SELECT parent_id FROM organizations WHERE id=?",Long.class,firstKey));
        String deleteSecond="/department-admin/organizations/"+tenant+"/departments/"+secondKey+"/delete";
        assertEquals(403,postAs(deleteSecond,Map.of("confirmed",true),departmentAdmin).getStatusCode().value());
        assertEquals(200,postAs(deleteSecond,Map.of("confirmed",true),manager).getStatusCode().value());
        assertTrue(Boolean.TRUE.equals(jdbc.queryForObject("SELECT disabled FROM organizations WHERE id=?",Boolean.class,secondKey)));
        var other=postAs("/platform/tenants",Map.of("name","Other tenant"),platform); long otherTenant=json(other).path("id").asLong();
        assertEquals(HttpStatus.FORBIDDEN,postAs("/department-admin/organizations/"+otherTenant+"/departments",Map.of("name","other","personnel_number","X","initial_password","initial"),manager).getStatusCode());
        String otherCode=json(other).path("code").asText();
        assertEquals(200,postAs("/platform/tenants/"+otherTenant+"/claimable-administrators",Map.of("personnel_number","TA2","initial_password","initial"),platform).getStatusCode().value());
        assertEquals(200,postAs("/me/tenant-administrators/claim",Map.of("tenant_code",otherCode,"personnel_number","TA2","password","initial"),manager).getStatusCode().value());
        assertEquals(2,json(get("/me/tenant-administrators",manager)).size());
        var revoked=postAs("/platform/tenants/"+tenant+"/claimable-administrators/"+adminId+"/revoke",Map.of("reason","管理权收回"),platform);
        assertEquals(HttpStatus.OK,revoked.getStatusCode(),revoked.getBody());
        assertEquals(HttpStatus.FORBIDDEN,postAs(rootPath,Map.of("name","third","personnel_number","D3","initial_password","initial"),manager).getStatusCode());
        assertEquals(1,json(get("/me/tenant-administrators",manager)).size());
        assertEquals(200,postAs("/department-admin/organizations/"+otherTenant+"/departments",Map.of("name","other","personnel_number","X","initial_password","initial"),manager).getStatusCode().value());
    }

    @Test
    void tenantAdministratorClaimLocksAndEnforcesExistingDepartmentOwnership() throws Exception {
        long platformId=createAdmin("super_admin",null), firstId=createUser("13800139781"), secondId=createUser("13800139782");
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true), first=token(firstId,null,Instant.now().plusSeconds(3600),true), second=token(secondId,null,Instant.now().plusSeconds(3600),true);
        var created=postAs("/platform/tenants",Map.of("name","Claim test"),platform);
        long tenant=json(created).path("id").asLong();String code=json(created).path("code").asText();
        var pending=postAs("/platform/tenants/"+tenant+"/claimable-administrators",Map.of("personnel_number","P1","initial_password","secret"),platform);
        long id=json(pending).path("id").asLong();
        for(int i=0;i<5;i++) {
            var response=postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","P1","password","wrong"),first);
            assertEquals(i==4?429:401,response.getStatusCode().value(),response.getBody());
        }
        assertEquals(429,postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","P1","password","secret"),first).getStatusCode().value());
        jdbc.update("UPDATE tenant_administrator_identities SET locked_until=now()-interval '1 second' WHERE id=?",id);
        long person=jdbc.queryForObject("SELECT person_id FROM tenant_administrator_identities WHERE id=?",Long.class,id);
        long dept=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?, 'existing') RETURNING id",Long.class,tenant);
        jdbc.update("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,status,role) VALUES (?,?,?,?,'active','member')",tenant,dept,person,secondId);
        var body=Map.of("tenant_code",code,"personnel_number","P1","password","secret");
        assertEquals(409,postAs("/me/tenant-administrators/claim",body,first).getStatusCode().value());
        assertEquals(200,postAs("/me/tenant-administrators/claim",body,second).getStatusCode().value());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM tenant_administrator_identities WHERE id=? AND password_hash IS NOT NULL",Integer.class,id));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE tenant_id=? AND action='tenant_administrator.claim' AND result='success'",Integer.class,tenant));
    }

    @Test
    void competingTenantAndDepartmentClaimsCannotBindTheSamePersonToDifferentUsers() throws Exception {
        long platformId=createAdmin("super_admin",null), firstId=createUser("13800139783"), secondId=createUser("13800139784");
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true), first=token(firstId,null,Instant.now().plusSeconds(3600),true), second=token(secondId,null,Instant.now().plusSeconds(3600),true);
        var created=postAs("/platform/tenants",Map.of("name","Concurrent claim tenant"),platform);
        long tenant=json(created).path("id").asLong(); String code=json(created).path("code").asText();
        assertEquals(200,postAs("/platform/tenants/"+tenant+"/claimable-administrators",Map.of("personnel_number","SHARED","initial_password","secret"),platform).getStatusCode().value());
        long person=jdbc.queryForObject("SELECT person_id FROM tenant_administrator_identities WHERE tenant_id=?",Long.class,tenant);
        long dept=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name,public_department_id) VALUES (?, 'existing',1) RETURNING id",Long.class,tenant);
        String hash=new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode("secret");
        jdbc.update("INSERT INTO department_accounts(tenant_id,department_id,person_id,password_hash,password_expires_at) VALUES (?,?,?,?,now()+interval '7 days')",tenant,dept,person,hash);
        var ready=new CountDownLatch(2);var start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)) {
            var a=executor.submit(()->{ready.countDown();start.await();return postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","SHARED","password","secret"),first).getStatusCode().value();});
            var b=executor.submit(()->{ready.countDown();start.await();return postAs("/me/department-accounts/claim",Map.of("organization_id",code,"department_id",1,"personnel_number","SHARED","password","secret"),second).getStatusCode().value();});
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();
            int one=a.get(15,TimeUnit.SECONDS),two=b.get(15,TimeUnit.SECONDS);
            assertTrue((one==200 && two==409)||(one==409 && two==200),one+", "+two);
        }
        assertEquals(1,jdbc.queryForObject("SELECT (SELECT count(*) FROM tenant_administrator_identities WHERE tenant_id=? AND status='active') + (SELECT count(*) FROM department_accounts WHERE tenant_id=? AND status='active')",Integer.class,tenant,tenant));
    }

    @Test
    void emptyTenantCanBeDisabledRestoredAndCancelledWithoutLeavingManagerAccess() throws Exception {
        long platformId=createAdmin("super_admin",null), managerId=createUser("13800139785");
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true), manager=token(managerId,null,Instant.now().plusSeconds(3600),true);
        var created=postAs("/platform/tenants",Map.of("name","Empty lifecycle"),platform);
        long tenant=json(created).path("id").asLong();String code=json(created).path("code").asText();
        assertEquals(200,postAs("/platform/tenants/"+tenant+"/claimable-administrators",Map.of("personnel_number","P1","initial_password","secret"),platform).getStatusCode().value());
        assertEquals(200,postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","P1","password","secret"),manager).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/tenants/"+tenant+"/status",Map.of("disabled",true,"reason","暂停使用"),platform).getStatusCode().value());
        assertEquals(0,json(get("/me/tenant-administrators",manager)).size());
        assertEquals(403,postAs("/department-admin/organizations/"+tenant+"/departments",Map.of("name","first","personnel_number","D1","initial_password","secret"),manager).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/tenants/"+tenant+"/status",Map.of("disabled",false,"reason","恢复使用"),platform).getStatusCode().value());
        assertEquals(1,json(get("/me/tenant-administrators",manager)).size());
        assertEquals(200,postAs("/platform/organization-recovery/"+code+"/cancel",Map.of("reason","停止运营","confirmed",true),platform).getStatusCode().value());
        assertEquals(0,json(get("/me/tenant-administrators",manager)).size());
        assertEquals("revoked",jdbc.queryForObject("SELECT status FROM tenant_administrator_identities WHERE tenant_id=?",String.class,tenant));
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE tenant_id=? AND action='organization.cancel'",Integer.class,tenant));
    }

    @Test
    void legacyCombinedOrganizationCreationIsRejectedInsteadOfSilentlyDroppingItsFields() throws Exception {
        long platformId=createAdmin("super_admin",null);String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        var response=postAs("/platform/organizations",Map.of("name","old client","department_name","root","personnel_number","admin","initial_password","secret"),platform);
        assertEquals(400,response.getStatusCode().value());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM tenants WHERE name='old client'",Integer.class));
    }

    @Test
    void platformCanReissueExpiredTenantAdministratorClaim() throws Exception {
        long platformId=createAdmin("super_admin",null), managerId=createUser("13800139786");
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true), manager=token(managerId,null,Instant.now().plusSeconds(3600),true);
        var tenantResponse=postAs("/platform/tenants",Map.of("name","Expired claim"),platform);
        long tenant=json(tenantResponse).path("id").asLong();String code=json(tenantResponse).path("code").asText();
        String endpoint="/platform/tenants/"+tenant+"/claimable-administrators";
        var issued=postAs(endpoint,Map.of("personnel_number","P1","initial_password","old"),platform);long id=json(issued).path("id").asLong();
        jdbc.update("UPDATE tenant_administrator_identities SET password_expires_at=now()-interval '1 second' WHERE id=?",id);
        assertEquals(401,postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","P1","password","old"),manager).getStatusCode().value());
        assertEquals(200,postAs(endpoint+"/"+id+"/revoke",Map.of("reason","凭据过期"),platform).getStatusCode().value());
        var reissued=postAs(endpoint,Map.of("personnel_number","P1","initial_password","new"),platform);
        assertEquals(200,reissued.getStatusCode().value(),reissued.getBody());assertEquals(id,json(reissued).path("id").asLong());
        assertEquals(200,postAs("/me/tenant-administrators/claim",Map.of("tenant_code",code,"personnel_number","P1","password","new"),manager).getStatusCode().value());
    }

    @Test
    void onlyPrimaryAdministratorsCanMintAdministratorAccounts() throws Exception {
        long platformId=createAdmin("super_admin",null), primaryUser=createUser("13800139691"), secondaryUser=createUser("13800139692");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Escalation org","Root","MAIN","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();
        String code=(String)org.get("organization_id");
        claim(primaryUser,code,root,"MAIN","password");
        var second=departmentManagement.createAccount(primaryUser,tenant,root,"SECOND","password",true);
        long secondAccount=((Number)second.get("account_id")).longValue();
        claim(secondaryUser,code,root,"SECOND","password");
        assertFalse(departmentManagement.managed(secondaryUser).getFirst().highRisk());
        // 需求 6：后增加的管理员不能创建管理员账号（等价于增加管理员）。
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(secondaryUser,tenant,root,"OTHER","password",true));
        assertEquals(HttpStatus.FORBIDDEN,postAs("/department-admin/organizations/"+tenant+"/departments/"+root+"/accounts",
                Map.of("personnel_number","OTHER","initial_password","password","administrator",true),
                token(secondaryUser,null,Instant.now().plusSeconds(3600),true)).getStatusCode());
        // 日常操作仍可用：创建普通成员；但不能把成员提升为管理员。
        var member=departmentManagement.createAccount(secondaryUser,tenant,root,"MEMBER1","password",false);
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentRoles.setAdministrator(secondaryUser,tenant,root,((Number)member.get("account_id")).longValue(),true));
        assertEquals("member",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,((Number)member.get("account_id")).longValue()));
        // 非管理员仍不能创建任何账号。
        long outsider=createUser("13800139693");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentManagement.createAccount(outsider,tenant,root,"M2","password",false));
        // 主管理员可以创建其他管理员账号。
        assertNotNull(departmentManagement.createAccount(primaryUser,tenant,root,"THIRD","password",true).get("account_id"));
        assertEquals("admin",jdbc.queryForObject("SELECT role FROM department_accounts WHERE id=?",String.class,secondAccount));
    }

    @Test
    void postAddedAdministratorsMustHandOverPrimaryBeforeSelfUnbindAndLoginErrorsAreDistinct() throws Exception {
        long platformId=createAdmin("super_admin",null), primaryUser=createUser("13800139681"), secondaryUser=createUser("13800139682"), outsider=createUser("13800139683");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Unbind org","Root","MAIN","password");
        long tenant=((Number)org.get("tenant_id")).longValue(), root=((Number)org.get("department_key")).longValue();
        String code=(String)org.get("organization_id");
        claim(primaryUser,code,root,"MAIN","password");
        long secondaryAccount=((Number)departmentManagement.createAccount(primaryUser,tenant,root,"SECOND","password",true).get("account_id")).longValue();
        claim(secondaryUser,code,root,"SECOND","password");
        // 需求 7.1、7.2：管理员自行解绑前须先完成主管理员交接。
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentUnbind.requestCode(secondaryUser,secondaryAccount,"127.0.0.21"));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> departmentUnbind.unbind(secondaryUser,secondaryAccount,"123456"));
        assertEquals("active",jdbc.queryForObject("SELECT status FROM department_accounts WHERE id=?",String.class,secondaryAccount));
        // 管理员权限被撤销后，其普通成员身份可以自行解绑，且不影响主管理员身份。
        departmentRoles.setAdministrator(primaryUser,tenant,root,secondaryAccount,false);
        departmentUnbind.requestCode(secondaryUser,secondaryAccount,"127.0.0.22");
        departmentUnbind.unbind(secondaryUser,secondaryAccount,"123456");
        assertEquals("pending",jdbc.queryForObject("SELECT status FROM department_accounts WHERE id=?",String.class,secondaryAccount));
        assertEquals("primary",jdbc.queryForObject("SELECT role FROM department_accounts WHERE department_id=? AND role='primary'",String.class,root));
        // 需求 3.2、6.1：普通成员不能进入后台；凭证错误与无管理员身份返回不同状态。
        assertEquals(HttpStatus.OK,postOnce("/auth/department-admin/request-code",Map.of("phone","13800139683")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,postOnce("/auth/department-admin/verify",Map.of("phone","13800139683","code","123456")).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED,postOnce("/auth/department-admin/verify",Map.of("phone","13800139681","code","000000")).getStatusCode());
        personalPassword.requestCode(outsider,"127.0.0.23");
        personalPassword.setPassword(outsider,"123456","outsider-password");
        assertEquals(HttpStatus.FORBIDDEN,postOnce("/auth/department-admin/password",Map.of("phone","13800139683","password","outsider-password")).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED,postOnce("/auth/department-admin/password",Map.of("phone","13800139681","password","wrong-password")).getStatusCode());
    }

    @Test
    void paginationFiltersScopeBeforeLimitingAndUsesStableCursors() throws Exception {
        long platformId=createAdmin("super_admin",null), rootUser=createUser("13800139761"), childUser=createUser("13800139762");
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(platformId,null,"super_admin","platform");
        var org=createLegacyOrganization(platform,"Page org","Root","ROOT","password");
        long tenant=((Number)org.get("tenant_id")).longValue(),root=((Number)org.get("department_key")).longValue();String code=(String)org.get("organization_id");
        claim(rootUser,code,root,"ROOT","password");
        long child=((Number)departmentManagement.createDepartment(rootUser,tenant,root,"Child","CHILD","password").get("department_key")).longValue();
        claim(childUser,code,child,"CHILD","password");
        for(int i=0;i<3;i++) organizationContent.create(rootUser,tenant,new com.chronocloud.chronoflow.department.service.OrganizationContentService.Draft("todo","Child "+i,null,null,List.of(child)));
        jdbc.update("INSERT INTO organization_content(tenant_id,kind,title) SELECT ?, 'todo', 'Private '||n FROM generate_series(1,510) n",tenant);
        jdbc.update("INSERT INTO organization_content_audiences(tenant_id,content_id,department_id) SELECT ?,id,? FROM organization_content WHERE tenant_id=? AND title LIKE 'Private %'",tenant,root,tenant);
        var page=new com.chronocloud.chronoflow.department.service.DepartmentPage(null,2);
        var first=organizationContent.managed(childUser,tenant,page);assertEquals(2,first.size());
        var second=organizationContent.managed(childUser,tenant,new com.chronocloud.chronoflow.department.service.DepartmentPage(first.getLast().content().id(),2));
        assertEquals(1,second.size());assertTrue(first.getLast().content().id()>second.getFirst().content().id());
        var visible=organizationContent.visible(childUser,page);assertEquals(2,visible.size());
        assertEquals(1,organizationContent.visible(childUser,new com.chronocloud.chronoflow.department.service.DepartmentPage(visible.getLast().id(),2)).size());
        long rootAccount=jdbc.queryForObject("SELECT id FROM department_accounts WHERE department_id=? AND role='primary'",Long.class,root),childAccount=jdbc.queryForObject("SELECT id FROM department_accounts WHERE department_id=? AND role='primary'",Long.class,child);
        jdbc.update("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message) SELECT ?,?,?,?,'visible '||n FROM generate_series(1,3) n",tenant,child,childAccount,childUser);
        jdbc.update("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message) SELECT ?,?,?,?,'hidden '||n FROM generate_series(1,510) n",tenant,root,rootAccount,rootUser);
        var feedback=organizationFeedback.list(childUser,tenant,page);assertEquals(2,feedback.size());assertTrue(feedback.stream().allMatch(f -> f.departmentId()==child));
        assertEquals(1,organizationFeedback.list(childUser,tenant,new com.chronocloud.chronoflow.department.service.DepartmentPage(feedback.getLast().id(),2)).size());
        var audits=departmentAudit.forManager(rootUser,tenant,page);assertEquals(2,audits.size());assertTrue(departmentAudit.forManager(rootUser,tenant,new com.chronocloud.chronoflow.department.service.DepartmentPage(audits.getLast().id(),2)).stream().allMatch(a -> a.id()<audits.getLast().id()));
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> new com.chronocloud.chronoflow.department.service.DepartmentPage(null,101));
        String token=token(childUser,null,Instant.now().plusSeconds(3600),true);
        assertEquals(HttpStatus.BAD_REQUEST,get("/me/organization-content?limit=0",token).getStatusCode());
        assertEquals(2,json(get("/me/organization-content?limit=2",token)).size());
        jdbc.update("INSERT INTO organization_notifications(user_id,tenant_id,department_id,message) SELECT ?,?,?,'notice '||n FROM generate_series(1,3) n",childUser,tenant,child);
        var noticeFirst=json(get("/me/organization-notifications?limit=2",token));assertEquals(2,noticeFirst.size());
        var noticeNext=json(get("/me/organization-notifications?limit=2&before="+noticeFirst.get(1).get("id").asLong(),token));assertEquals(1,noticeNext.size());
        assertTrue(noticeNext.get(0).get("id").asLong()<noticeFirst.get(1).get("id").asLong());
        jdbc.update("UPDATE department_accounts SET status='pending',user_id=NULL WHERE id=?",childAccount);
        assertEquals(HttpStatus.FORBIDDEN,get("/department-admin/organizations/"+tenant+"/content?before="+first.getLast().content().id(),token).getStatusCode());
        assertEquals(0,json(get("/me/organization-content?limit=2&before="+visible.getLast().id(),token)).size());
    }

    @Test
    void departmentAdminLoginRequiresExistingManagerIdentity() throws Exception {
        long adminId=createAdmin("super_admin",null);
        var platform=new com.chronocloud.chronoflow.auth.security.AdminPrincipal(adminId,null,"super_admin","platform");
        long manager=createUser("13800139861");
        createUser("13800139862");
        var org=createLegacyOrganization(platform,"Login organization","Root","M1","password");
        long root=((Number)org.get("department_key")).longValue();
        claim(manager,(String)org.get("organization_id"),root,"M1","password");
        assertEquals(HttpStatus.OK,postOnce("/auth/department-admin/request-code",Map.of("phone","13800139861")).getStatusCode());
        var login=postOnce("/auth/department-admin/verify",Map.of("phone","13800139861","code","123456"));
        assertEquals(HttpStatus.OK,login.getStatusCode());
        String token=json(login).get("access_token").asText();
        var departments=get("/department-admin/departments",token);
        assertEquals(HttpStatus.OK,departments.getStatusCode());
        assertEquals(root,json(departments).get(0).get("id").asLong());
        assertEquals(HttpStatus.NOT_FOUND,postAs("/me/tenants/lookup",Map.of("tenant_code",org.get("organization_id"),"personnel_number","M1"),token).getStatusCode());
        assertEquals(HttpStatus.OK,postOnce("/auth/department-admin/request-code",Map.of("phone","13800139862")).getStatusCode());
        assertEquals(HttpStatus.FORBIDDEN,postOnce("/auth/department-admin/verify",Map.of("phone","13800139862","code","123456")).getStatusCode());
    }

    @Test
    void returningInsertsAreNotReusedFromMybatisSessionCache() {
        long userId = createUser("13800139887");
        var transaction = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        transaction.executeWithoutResult(status -> {
            long first = todoMapper.create(userId, "same", false, null, null, null, null);
            long second = todoMapper.create(userId, "same", false, null, null, null, null);
            assertNotEquals(first, second);
        });
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM todos WHERE user_id=?", Integer.class, userId));
    }

    @Test
    void mybatisMapsAvatarAndIdentityRecordsWithNullableFields() {
        long userId = createUser("13800139888");
        OffsetDateTime expiry = OffsetDateTime.now(ZoneOffset.UTC).plusHours(1).withNano(0);
        avatarRepository.createIntent("intent-test", userId, "avatars/example.jpg", 123, expiry);
        var intent = avatarRepository.lockIntent("intent-test", userId).getFirst();
        assertEquals("avatars/example.jpg", intent.key());
        assertEquals(123, intent.size());
        assertEquals(expiry.toInstant(), intent.expires().toInstant());
        assertNull(intent.completed());
        assertTrue(avatarRepository.lockIntent("intent-test", userId + 1).isEmpty());

        realNameRepository.savePending(userId, "certify-test", "encrypted-name", "encrypted-id", "fingerprint");
        var identity = realNameRepository.verification(userId);
        assertEquals("certify-test", identity.certifyId());
        assertFalse(identity.verified());
        realNameRepository.markVerified(userId);
        assertTrue(realNameRepository.verification(userId).verified());
    }

    @Test
    void verificationChecksPolicyBoundsBeforeConsumingOtpThenIssuesCompatibleThirtyDayToken() throws Exception {
        String phone = "13800139001";
        issueCode(phone, "123456", Instant.now().plusSeconds(300));

        ResponseEntity<String> policyTooLong = post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", true,
                "legal_policy_version", "x".repeat(33)));
        assertEquals(422, policyTooLong.getStatusCode().value());
        assertTrue(json(policyTooLong).path("detail").isArray());
        assertEquals("legal_policy_version", json(policyTooLong).path("detail").get(0).path("loc").get(1).asText());
        assertEquals(422, post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "legal_policy_version", "1.0")).getStatusCode().value());
        assertEquals(400, post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", false,
                "legal_policy_version", "1.0")).getStatusCode().value());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));

        ResponseEntity<String> response = post("/auth/verify", Map.of(
                "phone", phone, "code", "123456", "age_confirmed", true, "legal_policy_version", "1.0"));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        JsonNode payload = json(response);
        assertEquals("bearer", payload.path("token_type").asText());
        assertEquals(phone, payload.path("user").path("phone").asText());
        Jwt jwt = jwtDecoder.decode(payload.path("access_token").asText());
        assertEquals(Long.toString(payload.path("user").path("id").asLong()), jwt.getSubject());
        assertEquals("user", jwt.getClaimAsString("type"));
        assertEquals(30L * 24 * 60 * 60, jwt.getExpiresAt().getEpochSecond() - jwt.getIssuedAt().getEpochSecond(), 2L);
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
    }

    @Test
    void requestedOtpIsStoredWithPythonCompatibleDigestAndRateLimited() throws Exception {
        ResponseEntity<String> issued = post("/auth/request-code", Map.of("phone", "13800139010"));
        assertEquals(200, issued.getStatusCode().value(), issued.getBody());
        JsonNode payload = json(issued);
        assertEquals("123456", payload.path("development_code").asText());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
        assertEquals(429, postOnce("/auth/request-code", Map.of("phone", "13800139010")).getStatusCode().value());
        ResponseEntity<String> login = post("/auth/verify", verifyBody("13800139010", "123456"));
        assertEquals(200, login.getStatusCode().value(), login.getBody());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
    }

    @Test
    void otpRateLimitUsesForwardedClientAddressInsteadOfProxyAddress() throws Exception {
        for (String pair : List.of("13800139031:198.51.100.31", "13800139032:198.51.100.32")) {
            String[] values = pair.split(":");
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.set("X-Forwarded-For", values[1]);
            ResponseEntity<String> response = http.exchange(uri("/auth/request-code"), HttpMethod.POST,
                    new HttpEntity<>(Map.of("phone", values[0]), headers), String.class);
            assertEquals(200, response.getStatusCode().value(), response.getBody());
        }
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(DISTINCT ip_key) FROM verification_sends", Integer.class));
    }

    @Test
    void emailBindingUsesOtpChallengesAndEnforcesUniqueOwnership() throws Exception {
        long userId=createUser("13800139013");
        String userToken=token(userId,null,Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> invalid=send(HttpMethod.POST,"/auth/email/request-code",Map.of("email","bad"),userToken);
        assertEquals(422,invalid.getStatusCode().value());
        ResponseEntity<String> issued=send(HttpMethod.POST,"/auth/email/request-code",Map.of("email"," Owner@Example.test "),userToken);
        assertEquals(200,issued.getStatusCode().value(),issued.getBody());
        String code=json(issued).path("development_code").asText(); assertEquals("123456",code);
        ResponseEntity<String> verified=send(HttpMethod.POST,"/auth/email/verify",Map.of("email","owner@example.test","code",code),userToken);
        assertEquals(200,verified.getStatusCode().value(),verified.getBody());
        assertEquals("owner@example.test",jdbc.queryForObject("SELECT email FROM email_bindings WHERE user_id=?",String.class,userId));
        long other=createUser("13800139014");
        assertEquals(409,send(HttpMethod.POST,"/auth/email/request-code",Map.of("email","owner@example.test"),token(other,null,Instant.now().plusSeconds(3600),true)).getStatusCode().value());
    }

    @Test
    void wrongExpiredLimitedAndReusedCodesAreRejected() throws Exception {
        String phone = "13800139002";
        issueCode(phone, "654321", Instant.now().plusSeconds(300));
        for (int attempt = 0; attempt < 5; attempt++) {
            assertEquals(401, post("/auth/verify", verifyBody(phone, "111111")).getStatusCode().value());
        }
        assertEquals(5, jdbc.queryForObject("SELECT attempts FROM verification_challenges", Integer.class));
        // TestRestTemplate's Apache client retries 429 responses; use the JDK client to
        // assert the first response because retrying correctly observes the consumed challenge.
        assertEquals(429, postOnce("/auth/verify", verifyBody(phone, "654321")).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM verification_challenges", Integer.class));
        assertEquals(401, post("/auth/verify", verifyBody(phone, "654321")).getStatusCode().value());

        issueCode(phone, "123456", Instant.now().minusSeconds(5));
        ResponseEntity<String> expired = post("/auth/verify", verifyBody(phone, "123456"));
        assertEquals(401, expired.getStatusCode().value());
        assertEquals("验证码无效或已过期", json(expired).path("detail").asText());
    }

    @Test
    void adminTokensRequireExpiry() throws Exception {
        long adminId = createAdmin("super_admin", null);
        assertEquals(401, get("/admin/me", token(adminId, "admin", null, true)).getStatusCode().value());
        assertEquals(200, get("/admin/me", token(adminId, "admin", Instant.now().plusSeconds(3600), true)).getStatusCode().value());
    }

    @Test
    void adminLogoutRevokesOnlyTheCurrentToken() {
        long adminId = createAdmin("super_admin", null);
        String first = token(adminId, "admin", Instant.now().plusSeconds(3600), true);
        String second = token(adminId, "admin", Instant.now().plusSeconds(7200), true);
        assertEquals(200, get("/admin/me", first).getStatusCode().value());
        assertEquals(200, postAs("/admin/logout", null, first).getStatusCode().value());
        assertEquals(401, get("/admin/me", first).getStatusCode().value());
        assertEquals(200, get("/admin/me", second).getStatusCode().value());
    }

    @Test
    void tokenTypeExpiryLogoutAndDisabledStateAreEnforced() throws Exception {
        long userId = createUser("13800139003");
        String normal = token(userId, null, Instant.now().plusSeconds(3600), true);
        assertEquals(200, get("/todos", normal).getStatusCode().value());

        assertEquals(401, get("/todos", token(userId, "admin", Instant.now().plusSeconds(3600), true)).getStatusCode().value());
        assertEquals(401, get("/todos", token(userId, null, Instant.now().minusSeconds(5), true)).getStatusCode().value());
        assertEquals(401, get("/todos", token(userId, null, Instant.now().plusSeconds(3600), false)).getStatusCode().value());

        HttpHeaders headers = bearer(normal);
        ResponseEntity<String> logout = http.exchange(uri("/auth/logout"), HttpMethod.POST,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, logout.getStatusCode().value(), logout.getBody());
        assertEquals(401, get("/todos", normal).getStatusCode().value());

        String activeToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        jdbc.update("UPDATE users SET disabled = true WHERE id = ?", userId);
        ResponseEntity<String> disabled = get("/todos", activeToken);
        assertEquals(403, disabled.getStatusCode().value());
        assertEquals("Account disabled", json(disabled).path("detail").asText());
    }

    @Test
    void authenticatedProfileReturnsCompatibleAccountFields() throws Exception {
        long userId = createUser("13800139009");
        ResponseEntity<String> response = get("/auth/me", token(userId, null, Instant.now().plusSeconds(3600), true));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        JsonNode body = json(response);
        assertEquals(userId, body.path("id").asLong());
        assertEquals("13800139009", body.path("phone").asText());
        assertEquals("9009用户", body.path("nickname").asText());
        assertTrue(body.path("real_name_status").asText().equals("unverified"));
        assertTrue(body.path("tenant").isNull());
    }

    @Test
    void profileDecryptsPythonFernetIdentityAndMasksNumber() throws Exception {
        long userId = createUser("13800139020");
        jdbc.update("INSERT INTO real_name_verifications(user_id,verified,encrypted_name,encrypted_id_number,updated_at) VALUES (?,true,?,?,now())", userId,
                "gAAAAABrFmdm600ak0p0XRjgOjdikxT9JD5VI39mr9Avhur7UabsJZBlBCAl9qe-HbP1bd57cKGe3FAaIPLf4hk5C45wIIg8uQ==",
                "gAAAAABrFmdmSiXGL9JCrUhInNcVHNAC3MNf5W0Kzw1RpzRG7A8E6BC3sM-6zGpbtNGadd9n-wFym7YzHvp-r8SzKcGlOPphbueFc9yr1UzxkwElckqGngI=");
        ResponseEntity<String> response = get("/auth/me", token(userId, null, Instant.now().plusSeconds(3600), true));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals("张三", json(response).path("real_name").asText());
        assertEquals("110***********1234", json(response).path("real_name_id_number_masked").asText());
    }

    @Test
    void avatarDeletionQueuesTheExistingPrivateObject() throws Exception {
        long userId = createUser("13800139021");
        jdbc.update("UPDATE users SET avatar_key=? WHERE id=?", "avatars/users/21/old.jpg", userId);
        ResponseEntity<String> response = http.exchange(uri("/auth/profile/avatar"), HttpMethod.DELETE,
                new HttpEntity<>(null, bearer(token(userId, null, Instant.now().plusSeconds(3600), true))), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertTrue(json(response).path("avatar_url").isNull());
        assertNull(jdbc.queryForObject("SELECT avatar_key FROM users WHERE id=?", String.class, userId));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM avatar_object_cleanups WHERE object_key=?", Integer.class, "avatars/users/21/old.jpg"));
    }

    @Test
    void profileOrganizationsBelongToSelectedTenantPerson() throws Exception {
        long userId = createUser("13800139019");
        long firstTenant = jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('profile-a','A') RETURNING id", Long.class);
        long secondTenant = jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('profile-b','B') RETURNING id", Long.class);
        long firstPerson = jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name,user_id) VALUES (?,'1','Person A',?) RETURNING id", Long.class, firstTenant, userId);
        long secondPerson = jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name,user_id) VALUES (?,'2','Person B',?) RETURNING id", Long.class, secondTenant, userId);
        long firstOrg = jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Org A') RETURNING id", Long.class, firstTenant);
        long secondOrg = jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Org B') RETURNING id", Long.class, secondTenant);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id) VALUES (?,?,?)", secondTenant, secondOrg, secondPerson);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id) VALUES (?,?,?)", firstTenant, firstOrg, firstPerson);
        ResponseEntity<String> response = get("/auth/me", token(userId, null, Instant.now().plusSeconds(3600), true));
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals("Person B", json(response).path("tenant").path("person_name").asText());
        assertEquals("Org B", json(response).path("tenant").path("organizations").get(0).asText());
    }

    @Test
    void accountDeletionRemovesOwnedRecordsAndQueuesPrivateAvatarObjects() throws Exception {
        long userId=createUser("13800139011");
        jdbc.update("UPDATE users SET avatar_key='avatars/users/1/current.jpg' WHERE id=?",userId);
        jdbc.update("INSERT INTO todos(user_id,title,completed,created_at) VALUES (?, 'owned',false,now())",userId);
        jdbc.update("INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at) VALUES (?, 'owned', now(),'[]',now(),now())",userId);
        jdbc.update("INSERT INTO email_bindings(user_id,email,verified_at) VALUES (?, 'owner@example.test',now())",userId);
        jdbc.update("INSERT INTO avatar_upload_intents(id,user_id,object_key,expected_size,expires_at) VALUES ('upload-1',?,'avatars/staging/1/upload.jpg',20,now()+interval '5 minutes')",userId);
        HttpHeaders headers=bearer(token(userId,null,Instant.now().plusSeconds(3600),true));
        ResponseEntity<String> response=http.exchange(uri("/auth/account"),HttpMethod.DELETE,new HttpEntity<>(null,headers),String.class);
        assertEquals(200,response.getStatusCode().value(),response.getBody());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE id=?",Integer.class,userId));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM todos WHERE user_id=?",Integer.class,userId));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?",Integer.class,userId));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM avatar_object_cleanups",Integer.class));
    }

    @Test
    void platformAccountManagementIsScopedAuditedAndNeverReturnsPersonalContent() throws Exception {
        long userId=createUser("13800139012");
        jdbc.update("INSERT INTO todos(user_id,title,completed,created_at) VALUES (?, 'private todo',false,now())",userId);
        jdbc.update("INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at) VALUES (?, 'private event',now(),'[]',now(),now())",userId);
        long platformId=createAdmin("super_admin",null);
        long tenantAdminId=createAdmin("tenant_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        String tenantAdmin=token(tenantAdminId,"admin",Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> list=get("/platform/accounts?status=active&page=1&size=10",platform);
        assertEquals(200,list.getStatusCode().value(),list.getBody());
        JsonNode items=json(list).path("items"); assertEquals(1,items.size());
        assertEquals("138****9012",items.get(0).path("phone_masked").asText());
        assertFalse(items.get(0).toString().contains("private todo"));
        assertEquals(403,get("/platform/accounts",tenantAdmin).getStatusCode().value());
        ResponseEntity<String> changed=http.exchange(uri("/platform/accounts/"+userId+"/status"),HttpMethod.PATCH,
                new HttpEntity<>(Map.of("disabled",true,"reason","用户请求停用"),bearer(platform)),String.class);
        assertEquals(200,changed.getStatusCode().value(),changed.getBody());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE target_id=? AND reason='用户请求停用'",Integer.class,Long.toString(userId)));
        assertEquals(403,get("/todos",token(userId,null,Instant.now().plusSeconds(3600),true)).getStatusCode().value());
    }

    @Test
    void platformCanCreateTenantProvisionAdminsAndAuditChanges() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> created=postAs("/platform/tenants",Map.of("name","迁移验收学院"),platform);
        assertEquals(200,created.getStatusCode().value(),created.getBody());
        JsonNode tenant=json(created); long tenantId=tenant.path("id").asLong();
        assertTrue(tenant.path("code").asText().matches("T[A-Z0-9]{7}"));
        assertEquals(1,json(get("/platform/tenants",platform)).path("items").size());
        // Exercise pre-existing legacy tenants without permitting new legacy-mode creation.
        jdbc.update("UPDATE tenants SET department_model=false WHERE id=?", tenantId);
        ResponseEntity<String> assigned=postAs("/platform/tenants/"+tenantId+"/admin",Map.of(
                "new_username","tenant-migration-admin","initial_password","tenant-password-123"),platform);
        assertEquals(200,assigned.getStatusCode().value(),assigned.getBody());
        assertEquals("tenant_admin",json(assigned).path("role").asText());
        long tenantAdminId=json(assigned).path("id").asLong();
        ResponseEntity<String> badLogin=post("/admin/login",Map.of("username","tenant-migration-admin","password","incorrect-password"));
        assertEquals(401,badLogin.getStatusCode().value());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE actor_admin_id=? AND action='admin.login' AND result='failure'",Integer.class,tenantAdminId));
        ResponseEntity<String> tenantLogin=post("/admin/login",Map.of("username","tenant-migration-admin","password","tenant-password-123"));
        assertEquals(200,tenantLogin.getStatusCode().value(),tenantLogin.getBody());
        JsonNode login=json(tenantLogin);
        assertEquals("tenant",login.path("workspace").asText());
        ResponseEntity<String> tenantMe=get("/admin/me",login.path("access_token").asText());
        assertEquals(200,tenantMe.getStatusCode().value(),tenantMe.getBody());
        JsonNode tenantProfile=json(tenantMe);
        assertEquals(tenantId,tenantProfile.path("tenant").path("id").asLong());
        ResponseEntity<String> detail=get("/platform/tenants/"+tenantId,platform);
        assertEquals(200,detail.getStatusCode().value(),detail.getBody());
        assertEquals(tenantAdminId,json(detail).path("admins").get(0).path("id").asLong());
        ResponseEntity<String> secondPlatform=postAs("/platform/admins",Map.of("username","second-platform","password","platform-password-456"),platform);
        assertEquals(200,secondPlatform.getStatusCode().value(),secondPlatform.getBody());
        ResponseEntity<String> disabled=http.exchange(uri("/platform/tenants/"+tenantId+"/status"),HttpMethod.PATCH,
                new HttpEntity<>(Map.of("disabled",true,"reason","暂停服务"),bearer(platform)),String.class);
        assertEquals(200,disabled.getStatusCode().value(),disabled.getBody());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE tenant_id=? AND action='tenant.status_change' AND reason='暂停服务'",Integer.class,tenantId));
    }

    @Test
    void concurrentAdminDisablesAcrossBothApisLeaveAnActivePlatformAdmin() throws Exception {
        long firstId=createAdmin("super_admin",null), secondId=createAdmin("super_admin",null);
        String first=token(firstId,"admin",Instant.now().plusSeconds(3600),true);
        String second=token(secondId,"admin",Instant.now().plusSeconds(3600),true);
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        try (var executor=Executors.newFixedThreadPool(2)) {
            var one=executor.submit(()->{ ready.countDown();start.await();return send(HttpMethod.PATCH,"/platform/admins/"+secondId+"/status",Map.of("disabled",true),first); });
            var two=executor.submit(()->{ ready.countDown();start.await();return send(HttpMethod.PATCH,"/admin/admins/"+firstId+"/status",Map.of("disabled",true),second); });
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();
            int a=one.get(15,TimeUnit.SECONDS).getStatusCode().value(),b=two.get(15,TimeUnit.SECONDS).getStatusCode().value();
            assertTrue((a==200 && (b==400 || b==401 || b==403)) || (b==200 && (a==400 || a==401 || a==403)),a+", "+b);
        }
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM admin_accounts WHERE role='super_admin' AND disabled=false",Integer.class));
    }

    @Test
    void cappedPageSizeDoesNotSkipAuditOrPersonRecords() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        jdbc.update("INSERT INTO audit_logs(actor_admin_id,actor_kind,action,target_type,target_id,result,created_at) SELECT ?, 'platform_admin','page.test','user',n::text,'success',now() FROM generate_series(1,201) n",platformId);
        assertEquals(200,json(get("/platform/audit?action=page.test&page=1&size=500",platform)).path("items").size());
        assertEquals(1,json(get("/platform/audit?action=page.test&page=2&size=500",platform)).path("items").size());
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('page-test','Page Test') RETURNING id",Long.class);
        String admin=token(createAdmin("tenant_admin",tenant),"admin",Instant.now().plusSeconds(3600),true);
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name) SELECT ?, 'P-'||n, 'Person '||n FROM generate_series(1,201) n",tenant);
        JsonNode first=json(get("/tenant/persons?page=1&size=500",admin));
        JsonNode second=json(get("/tenant/persons?page=2&size=500",admin));
        assertEquals(202,first.path("total").asInt());
        assertEquals(200,first.path("items").size());
        assertEquals(2,second.path("items").size());
    }

    @Test
    void tenantPeopleMembershipsAndOrganizationManagerScopeAreIsolated() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('scope-test','TSCOPETST','Scope Test') RETURNING id",Long.class);
        long tenantAdminId=createAdmin("tenant_admin",tenant); String tenantAdmin=token(tenantAdminId,"admin",Instant.now().plusSeconds(3600),true);
        long root=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Root') RETURNING id",Long.class,tenant);
        long child=jdbc.queryForObject("INSERT INTO organizations(tenant_id,parent_id,name) VALUES (?,?,'Child') RETURNING id",Long.class,tenant,root);
        long outside=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Outside') RETURNING id",Long.class,tenant);
        ResponseEntity<String> create=postAs("/tenant/persons",Map.of("name","Student","personnel_number","S-1","organization_ids",List.of(root)),tenantAdmin);
        assertEquals(200,create.getStatusCode().value(),create.getBody()); long student=json(create).path("id").asLong();
        assertEquals("unbound",json(create).path("binding_state").asText());
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/persons/"+student,Map.of("name","   "),tenantAdmin).getStatusCode().value());
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/persons/"+student,Map.of("personnel_number","   "),tenantAdmin).getStatusCode().value());
        assertEquals("Student",jdbc.queryForObject("SELECT name FROM tenant_persons WHERE id=?",String.class,student));
        ResponseEntity<String> duplicate=postAs("/tenant/persons",Map.of("name","Duplicate","personnel_number","S-1"),tenantAdmin);
        assertEquals(409,duplicate.getStatusCode().value());
        assertEquals(1,json(get("/tenant/persons?organization_id="+root,tenantAdmin)).path("total").asInt());
        assertEquals(404,get("/tenant/persons?organization_id="+outside,token(createAdmin("tenant_admin",jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('other-tenant','Other') RETURNING id",Long.class)),"admin",Instant.now().plusSeconds(3600),true)).getStatusCode().value());
        ResponseEntity<String> membership=postAs("/tenant/memberships",Map.of("person_id",student,"organization_id",root,"role","manager"),tenantAdmin);
        assertEquals(409,membership.getStatusCode().value()); // Creation already assigned the person as a member.
        long user=createUser("13800139123"); long managerId=createAdmin("tenant_admin",tenant,false);
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name,user_id) VALUES (?,?,?,?)",tenant,"admin-"+managerId,"Manager",user);
        long managerPerson=jdbc.queryForObject("SELECT id FROM tenant_persons WHERE tenant_id=? AND personnel_number=?",Long.class,tenant,"admin-"+managerId);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (?,?,?,'manager')",tenant,root,managerPerson);
        String manager=token(managerId,"admin",Instant.now().plusSeconds(3600),true);
        JsonNode scoped=json(get("/tenant/orgs",manager)); assertEquals("managed",scoped.path("scope").asText()); assertEquals(2,scoped.path("items").size());
        assertEquals(403,postAs("/tenant/orgs",Map.of("name","Forbidden"),manager).getStatusCode().value());
        assertEquals(404,get("/tenant/persons?organization_id="+outside,manager).getStatusCode().value());
        assertEquals(200,get("/tenant/persons/"+student,manager).getStatusCode().value());
        long childPerson=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'S-CHILD','Child Student') RETURNING id",Long.class,tenant);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id) VALUES (?,?,?)",tenant,child,childPerson);
        jdbc.update("UPDATE tenant_persons SET user_id=NULL WHERE id=?", managerPerson);
        assertEquals("managed", json(get("/tenant/orgs", manager)).path("scope").asText());
        assertEquals(1,json(get("/tenant/persons?q=S-CHILD",manager)).path("total").asInt());
        assertEquals(403, postAs("/tenant/orgs", Map.of("name", "Still forbidden after unlink"), manager).getStatusCode().value());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action='person.create' AND target_id=?",Integer.class,Long.toString(student)));
    }

    @Test
    void managerCannotSeeOutsideOrganizationsOrApproveCrossScopeBinding() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('scope-regression','TSCOPE999','Scope') RETURNING id",Long.class);
        long root=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Managed') RETURNING id",Long.class,tenant);
        long outside=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Private') RETURNING id",Long.class,tenant);
        long managerId=createAdmin("tenant_admin",tenant,false);
        long managerPerson=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,?, 'Manager') RETURNING id",Long.class,tenant,"admin-"+managerId);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (?,?,?,'manager')",tenant,root,managerPerson);
        long person=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'S-1','Student') RETURNING id",Long.class,tenant);
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id) VALUES (?,?,?),(?,?,?)",tenant,root,person,tenant,outside,person);
        String manager=token(managerId,"admin",Instant.now().plusSeconds(3600),true);
        JsonNode list=json(get("/tenant/persons?q=Student",manager));
        assertEquals(1,list.path("items").size());
        assertEquals(1,list.path("items").get(0).path("memberships").size());
        assertEquals("Managed",list.path("items").get(0).path("memberships").get(0).path("organization_name").asText());
        long user=createUser("13800139919");
        long request=jdbc.queryForObject("INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES (?,?,?,'pending') RETURNING id",Long.class,tenant,person,user);
        assertEquals(404,postAs("/tenant/join-requests/"+request+"/approve",Map.of(),manager).getStatusCode().value());
        assertNull(jdbc.queryForObject("SELECT user_id FROM tenant_persons WHERE id=?",Long.class,person));
    }

    @Test
    void accountSearchAndTenantWithoutOrganizationWork() throws Exception {
        long user=createUser("13800139920");
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('profile-regression','TPROFILE9','Profile') RETURNING id",Long.class);
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name,user_id) VALUES (?,'S-1','Student',?)",tenant,user);
        String userToken=token(user,null,Instant.now().plusSeconds(3600),true);
        assertEquals("Profile",json(get("/auth/me",userToken)).path("tenant").path("tenant_name").asText());
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        assertEquals(user,json(get("/platform/accounts?q=13800139920",platform)).path("items").get(0).path("id").asLong());
        String username=jdbc.queryForObject("SELECT username FROM admin_accounts WHERE id=?",String.class,platformId);
        assertEquals(409,postAs("/platform/tenants/"+tenant+"/admin",Map.of("existing_username",username),platform).getStatusCode().value());
    }

    @Test
    void personalTenantLookupJoinAndReviewPreservePendingBindingRules() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('join-test','TJOIN1234','Join Test') RETURNING id",Long.class);
        long person=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?, 'S-9','Student Nine') RETURNING id",Long.class,tenant);
        long user=createUser("13800139124");String userToken=token(user,null,Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> lookup=send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","tjoin1234","personnel_number","S-9"),userToken);
        assertEquals(200,lookup.getStatusCode().value(),lookup.getBody());JsonNode found=json(lookup);assertEquals("available",found.path("binding").asText());assertTrue(found.path("masked_name").asText().startsWith("S"));
        assertEquals(429,send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TJOIN1234","personnel_number","S-9"),userToken).getStatusCode().value());
        ResponseEntity<String> submitted=send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token",found.path("lookup_token").asText()),userToken);
        assertEquals(200,submitted.getStatusCode().value(),submitted.getBody());long request=json(submitted).path("id").asLong();assertEquals("pending",json(submitted).path("status").asText());
        assertEquals(1,json(send(HttpMethod.GET,"/me/tenants/requests",null,userToken)).size());
        long adminId=createAdmin("tenant_admin",tenant);String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> queue=get("/tenant/join-requests",admin);assertEquals(200,queue.getStatusCode().value(),queue.getBody());assertEquals("Student Nine",json(queue).path("items").get(0).path("person").path("name").asText());
        assertEquals(422,postAs("/tenant/join-requests/"+request+"/approve",Map.of("note","x".repeat(201)),admin).getStatusCode().value());
        assertEquals("pending",jdbc.queryForObject("SELECT status FROM join_requests WHERE id=?",String.class,request));
        ResponseEntity<String> approved=postAs("/tenant/join-requests/"+request+"/approve",Map.of("note","已核实"),admin);assertEquals(200,approved.getStatusCode().value(),approved.getBody());assertEquals("approved",json(approved).path("status").asText());
        assertEquals(user,jdbc.queryForObject("SELECT user_id FROM tenant_persons WHERE id=?",Long.class,person));assertEquals(1,json(send(HttpMethod.GET,"/me/tenants",null,userToken)).size());
        assertEquals(409,send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token",found.path("lookup_token").asText()),userToken).getStatusCode().value());
    }

    @Test
    void concurrentTenantLookupsCannotBypassPerUserThrottle() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('lookup-race','TLOOKUP01','Lookup Race') RETURNING id",Long.class);
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?, 'S-RACE','Student Race')",tenant);
        long user=createUser("13800139131");String accessToken=token(user,null,Instant.now().plusSeconds(3600),true);
        int requests=8;CountDownLatch ready=new CountDownLatch(requests),start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(requests)){
            var results=new java.util.ArrayList<java.util.concurrent.Future<ResponseEntity<String>>>();
            for(int i=0;i<requests;i++)results.add(executor.submit(()->submitLookupAtBarrier(ready,start,accessToken)));
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();int accepted=0,limited=0;
            for(var result:results){int status=result.get(10,TimeUnit.SECONDS).getStatusCode().value();if(status==200)accepted++;else if(status==429)limited++;else fail("Unexpected lookup status: "+status);}
            assertEquals(1,accepted);assertEquals(requests-1,limited);
        }
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM verification_sends",Integer.class));
    }

    @Test
    void tenantCsvPreviewImportExportAndMembershipRoleUpdatesAreAudited() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('csv-test','TCSV12345','CSV Test') RETURNING id",Long.class);
        long adminId=createAdmin("tenant_admin",tenant);String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        long org=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Class A') RETURNING id",Long.class,tenant);
        String csv="姓名,学号,组织\n\"Student, One\",A-1,Class A\nStudent Two,A-2,Missing\nStudent Three,A-1,Class A\n";
        String malformed="姓名,学号\n\"Student,A-9";
        assertEquals(422,postAs("/tenant/persons/import/preview",Map.of("csv_text",malformed),admin).getStatusCode().value());
        assertEquals(422,postAs("/tenant/persons/import",Map.of("csv_text",malformed),admin).getStatusCode().value());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=? AND personnel_number='A-9'",Integer.class,tenant));
        ResponseEntity<String> preview=postAs("/tenant/persons/import/preview",Map.of("csv_text",csv),admin);
        assertEquals(200,preview.getStatusCode().value(),preview.getBody());JsonNode previewBody=json(preview);assertEquals(1,previewBody.path("summary").path("ok").asInt());assertEquals(1,previewBody.path("summary").path("org_missing").asInt());assertEquals(1,previewBody.path("summary").path("duplicate").asInt());
        ResponseEntity<String> imported=postAs("/tenant/persons/import",Map.of("csv_text",csv),admin);
        assertEquals(200,imported.getStatusCode().value(),imported.getBody());assertEquals(1,json(imported).path("summary").path("created").asInt());assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=? AND name ILIKE '%Student%'",Integer.class,tenant));ResponseEntity<String> found=get("/tenant/persons?q=Student",admin);assertEquals(1,json(found).path("items").size(),found.getBody());long person=json(found).path("items").get(0).path("id").asLong();
        assertEquals("Student, One",json(get("/tenant/persons/"+person,admin)).path("name").asText());
        ResponseEntity<String> csvOut=get("/tenant/persons/export",admin);assertEquals(200,csvOut.getStatusCode().value());assertTrue(json(csvOut).path("csv_text").asText().contains("\"Student, One\""));
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'A-9','  =1+1')",tenant);
        String safeCsv=json(get("/tenant/persons/export",admin)).path("csv_text").asText();
        assertTrue(safeCsv.contains("\"'  =1+1\""),safeCsv);
        long memberId=json(get("/tenant/persons/"+person,admin)).path("memberships").get(0).path("id").asLong();
        ResponseEntity<String> membership=send(HttpMethod.PATCH,"/tenant/memberships/"+memberId,Map.of("role","manager"),admin);assertEquals(200,membership.getStatusCode().value(),membership.getBody());
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/memberships/"+memberId,Map.of("role","invalid"),admin).getStatusCode().value());
        ResponseEntity<String> demoted=send(HttpMethod.PATCH,"/tenant/memberships/"+memberId,Map.of("role","member"),admin);assertEquals(200,demoted.getStatusCode().value(),demoted.getBody());
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE tenant_id=? AND action='membership.role_change'",Integer.class,tenant));
    }

    @Test
    void tenantOrganizationTreeRejectsCyclesAndUnsafeDisabling() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('tree-test','Tree Test') RETURNING id",Long.class);
        String admin=token(createAdmin("tenant_admin",tenant),"admin",Instant.now().plusSeconds(3600),true);
        long root=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name) VALUES (?,'Root') RETURNING id",Long.class,tenant);
        long child=jdbc.queryForObject("INSERT INTO organizations(tenant_id,parent_id,name) VALUES (?,?,'Child') RETURNING id",Long.class,tenant,root);
        long grandchild=jdbc.queryForObject("INSERT INTO organizations(tenant_id,parent_id,name) VALUES (?,?,'Grandchild') RETURNING id",Long.class,tenant,child);
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/orgs/"+root,Map.of("name","   "),admin).getStatusCode().value());
        assertEquals("Root",jdbc.queryForObject("SELECT name FROM organizations WHERE id=?",String.class,root));
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/orgs/"+root,Map.of("move",true,"parent_id",root),admin).getStatusCode().value());
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/orgs/"+root,Map.of("move",true,"parent_id",grandchild),admin).getStatusCode().value());
        assertEquals(422,send(HttpMethod.PATCH,"/tenant/orgs/"+root,Map.of("name","Renamed","move",true,"parent_id",grandchild),admin).getStatusCode().value());
        assertEquals("Root",jdbc.queryForObject("SELECT name FROM organizations WHERE id=?",String.class,root));
        assertEquals(409,send(HttpMethod.PATCH,"/tenant/orgs/"+root+"/status",Map.of("disabled",true),admin).getStatusCode().value());
        ResponseEntity<String> moved=send(HttpMethod.PATCH,"/tenant/orgs/"+grandchild,Map.of("move",true,"parent_id",root),admin);
        assertEquals(200,moved.getStatusCode().value(),moved.getBody());assertEquals(root,json(moved).path("parent_id").asLong());
        ResponseEntity<String> disabled=send(HttpMethod.PATCH,"/tenant/orgs/"+child+"/status",Map.of("disabled",true),admin);
        assertEquals(200,disabled.getStatusCode().value(),disabled.getBody());
        jdbc.update("UPDATE organizations SET disabled=true WHERE id=?",root);
        assertEquals(409,send(HttpMethod.PATCH,"/tenant/orgs/"+child+"/status",Map.of("disabled",false),admin).getStatusCode().value());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE tenant_id=? AND action='org.move'",Integer.class,tenant));
    }

    @Test
    void personalJoinRequestsCanBeWithdrawnOrRejectedWithoutBindingTheAccount() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('withdraw-test','TWITH123','Withdraw Test') RETURNING id",Long.class);
        long first=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'S-1','First') RETURNING id",Long.class,tenant);
        long second=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'S-2','Second') RETURNING id",Long.class,tenant);
        long user1=createUser("13800139131"),user2=createUser("13800139132");String userToken1=token(user1,null,Instant.now().plusSeconds(3600),true),userToken2=token(user2,null,Instant.now().plusSeconds(3600),true);
        JsonNode l1=json(send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TWITH123","personnel_number","S-1"),userToken1));
        JsonNode r1=json(send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token",l1.path("lookup_token").asText()),userToken1));
        ResponseEntity<String> withdrawn=send(HttpMethod.POST,"/me/tenants/requests/"+r1.path("id").asLong()+"/withdraw",null,userToken1);
        assertEquals(200,withdrawn.getStatusCode().value(),withdrawn.getBody());assertEquals("withdrawn",json(withdrawn).path("status").asText());
        JsonNode l2=json(send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TWITH123","personnel_number","S-2"),userToken2));
        JsonNode r2=json(send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token",l2.path("lookup_token").asText()),userToken2));
        long adminId=createAdmin("tenant_admin",tenant);String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        ResponseEntity<String> rejected=postAs("/tenant/join-requests/"+r2.path("id").asLong()+"/reject",Map.of("note","名单不匹配"),admin);
        assertEquals(200,rejected.getStatusCode().value(),rejected.getBody());assertEquals("rejected",json(rejected).path("status").asText());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=? AND user_id IS NOT NULL",Integer.class,tenant));
        assertEquals(0,json(send(HttpMethod.GET,"/me/tenants",null,userToken1)).size());
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE tenant_id=? AND action='join.reject'",Integer.class,tenant));
    }

    @Test
    void simultaneousJoinRequestsForOnePersonHaveSingleWinner() throws Exception {
        long tenant=jdbc.queryForObject("INSERT INTO tenants(slug,code,name) VALUES ('race-test','TRACE1234','Race Test') RETURNING id",Long.class);
        jdbc.update("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,'S-RACE','Race')",tenant);
        long user1=createUser("13800139141"),user2=createUser("13800139142");String token1=token(user1,null,Instant.now().plusSeconds(3600),true),token2=token(user2,null,Instant.now().plusSeconds(3600),true);
        JsonNode l1=json(send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TRACE1234","personnel_number","S-RACE"),token1));
        JsonNode l2=json(send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TRACE1234","personnel_number","S-RACE"),token2));
        CountDownLatch ready=new CountDownLatch(2),start=new CountDownLatch(1);
        try(var pool=Executors.newFixedThreadPool(2)){
            var f1=pool.submit(()->submitJoinAtBarrier(ready,start,l1.path("lookup_token").asText(),token1));
            var f2=pool.submit(()->submitJoinAtBarrier(ready,start,l2.path("lookup_token").asText(),token2));
            assertTrue(ready.await(5,TimeUnit.SECONDS));start.countDown();ResponseEntity<String> a=f1.get(10,TimeUnit.SECONDS),b=f2.get(10,TimeUnit.SECONDS);
            assertEquals(1,List.of(a,b).stream().filter(r->r.getStatusCode().value()==200).count());assertEquals(1,List.of(a,b).stream().filter(r->r.getStatusCode().value()==409).count());
        }
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM join_requests WHERE tenant_id=? AND status='pending'",Integer.class,tenant));
    }

    @Test
    void tenantDataIsIsolatedAcrossTenantsAndPersonalRoutesRejectAdminTokens() throws Exception {
        long tenantA=jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('tenant-a','Tenant A') RETURNING id",Long.class);
        long tenantB=jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES ('tenant-b','Tenant B') RETURNING id",Long.class);
        String adminA=token(createAdmin("tenant_admin",tenantA),"admin",Instant.now().plusSeconds(3600),true);
        String adminB=token(createAdmin("tenant_admin",tenantB),"admin",Instant.now().plusSeconds(3600),true);
        long personA=json(postAs("/tenant/persons",Map.of("name","A Person","personnel_number","SAME-NO"),adminA)).path("id").asLong();
        long personB=json(postAs("/tenant/persons",Map.of("name","B Person","personnel_number","SAME-NO"),adminB)).path("id").asLong();
        assertNotEquals(personA,personB);
        assertEquals(404,get("/tenant/persons/"+personA,adminB).getStatusCode().value());
        assertEquals(403,get("/platform/tenants",adminB).getStatusCode().value());
        assertEquals(403,get("/platform/accounts",adminB).getStatusCode().value());
        assertEquals(401,get("/me/tenants",adminB).getStatusCode().value());
    }

    @Test
    void todosSupportCrudPartialPatchUserIsolationAndTimezoneLocationFields() throws Exception {
        long firstUser = createUser("13800139004");
        long secondUser = createUser("13800139005");
        String firstToken = token(firstUser, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(secondUser, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime dueAt = OffsetDateTime.parse("2026-12-08T09:30:00+08:00");

        assertEquals(422, send(HttpMethod.POST, "/todos", Map.of("title", "incomplete", "latitude", 30.0), firstToken).getStatusCode().value());

        ResponseEntity<String> created = send(HttpMethod.POST, "/todos", Map.of(
                "title", "my task", "completed", false, "due_at", dueAt.toString(),
                "place_name", "office", "latitude", 30.25, "longitude", 120.17), firstToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode item = json(created);
        long todoId = item.path("id").asLong();
        assertEquals(firstUser, item.path("user_id").asLong());
        assertEquals("office", item.path("place_name").asText());
        assertEquals(30.25, item.path("latitude").asDouble(), 0.00001);
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(item.path("due_at").asText()).toInstant());

        ResponseEntity<String> patch = send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("completed", true), firstToken);
        assertEquals(200, patch.getStatusCode().value());
        assertEquals("my task", json(patch).path("title").asText());
        assertEquals(true, json(patch).path("completed").asBoolean());
        assertEquals(dueAt.toInstant(), OffsetDateTime.parse(json(patch).path("due_at").asText()).toInstant());
        assertEquals("office", json(patch).path("place_name").asText());
        assertEquals(422, send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("latitude", "invalid"), firstToken).getStatusCode().value());

        ResponseEntity<String> cleared = send(HttpMethod.PATCH, "/todos/" + todoId, Map.of("due_at", ""), firstToken);
        // Invalid datetime must fail without modifying the persisted row.
        assertEquals(422, cleared.getStatusCode().value());
        ResponseEntity<String> clearDueAt = rawPatchNull("/todos/" + todoId, "due_at", firstToken);
        assertEquals(200, clearDueAt.getStatusCode().value());
        assertTrue(json(clearDueAt).path("due_at").isNull());

        assertEquals(200, get("/todos", firstToken).getStatusCode().value());
        assertEquals("[]", get("/todos", secondToken).getBody());
        ResponseEntity<String> foreign = send(HttpMethod.DELETE, "/todos/" + todoId, null, secondToken);
        assertEquals(404, foreign.getStatusCode().value());
        assertEquals("Todo not found", json(foreign).path("detail").asText());
        assertEquals(200, send(HttpMethod.DELETE, "/todos/" + todoId, null, firstToken).getStatusCode().value());
        assertEquals(404, send(HttpMethod.DELETE, "/todos/" + todoId, null, firstToken).getStatusCode().value());
    }

    @Test
    void concurrentPartialPatchesPreserveBothChanges() throws Exception {
        long userId = createUser("13800139006");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> created = send(HttpMethod.POST, "/todos", Map.of("title", "before", "completed", false), accessToken);
        long todoId = json(created).path("id").asLong();

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var titleChange = executor.submit(() -> concurrentPatch(ready, start, todoId, Map.of("title", "after"), accessToken));
            var completedChange = executor.submit(() -> concurrentPatch(ready, start, todoId, Map.of("completed", true), accessToken));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            assertEquals(200, titleChange.get(10, TimeUnit.SECONDS).getStatusCode().value());
            assertEquals(200, completedChange.get(10, TimeUnit.SECONDS).getStatusCode().value());
        }

        JsonNode result = json(get("/todos", accessToken)).get(0);
        assertEquals("after", result.path("title").asText());
        assertTrue(result.path("completed").asBoolean());
    }

    @Test
    void eventBatchIsAtomicAndIdempotent() throws Exception {
        long user = createUser("13800139821");
        long other = createUser("13800139822");
        String access = token(user, null, Instant.now().plusSeconds(3600), true);
        String otherAccess = token(other, null, Instant.now().plusSeconds(3600), true);
        var first = Map.of("title", "会议", "start_at", "2027-01-01T09:00:00+08:00");
        var second = Map.of("title", "复盘", "start_at", "2027-01-02T10:00:00+08:00");
        var payload = Map.of("request_id", "batch-request-123456789", "events", List.of(first, second));
        var created = send(HttpMethod.POST, "/events/batch", payload, access);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        assertEquals(2, json(created).size());
        var replay = send(HttpMethod.POST, "/events/batch", payload, access);
        assertEquals(200, replay.getStatusCode().value());
        assertEquals(json(created).get(0).path("id"), json(replay).get(0).path("id"));
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        assertEquals(409, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-123456789", "events", List.of(first)), access).getStatusCode().value());
        assertEquals(200, send(HttpMethod.POST, "/events/batch", payload, otherAccess).getStatusCode().value());
        var invalid = Map.of("title", "错误地点", "start_at", "2027-01-02T10:00:00+08:00", "latitude", 30.0);
        assertEquals(422, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-failure-123", "events", List.of(first, invalid)), access).getStatusCode().value());
        assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM event_batch_requests WHERE user_id=? AND request_id=?", Integer.class, user, "batch-request-failure-123"));
        var concurrent = Map.of("request_id", "batch-request-concurrent-123", "events", List.of(first, second));
        var ready = new CountDownLatch(2); var start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var one = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/events/batch", concurrent, access); });
            var two = executor.submit(() -> { ready.countDown(); start.await(); return send(HttpMethod.POST, "/events/batch", concurrent, access); });
            assertTrue(ready.await(5, TimeUnit.SECONDS)); start.countDown();
            var responseOne = one.get(15, TimeUnit.SECONDS); var responseTwo = two.get(15, TimeUnit.SECONDS);
            assertEquals(200, responseOne.getStatusCode().value(), responseOne.getBody());
            assertEquals(200, responseTwo.getStatusCode().value(), responseTwo.getBody());
            assertEquals(json(responseOne).get(0).path("id"), json(responseTwo).get(0).path("id"));
        }
        assertEquals(4, jdbc.queryForObject("SELECT COUNT(*) FROM events WHERE user_id=?", Integer.class, user));
        long attachment = insertAttachment(user, "agenda.txt", "text/plain");
        var attached = Map.of("title", "附件日程", "start_at", "2027-01-03T10:00:00+08:00", "attachment_ids", List.of(attachment), "reminder_minutes", 15,
                "recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 3));
        var withAttachment = Map.of("request_id", "batch-request-attachment-123", "events", List.of(attached));
        var result = send(HttpMethod.POST, "/events/batch", withAttachment, access);
        assertEquals(200, result.getStatusCode().value(), result.getBody());
        assertEquals(attachment, json(result).get(0).path("attachments").get(0).path("id").asLong());
        assertEquals(15, json(result).get(0).path("reminder_minutes").asInt());
        assertEquals("week", json(result).get(0).path("recurrence").path("unit").asText());
        var replayAttachment = send(HttpMethod.POST, "/events/batch", withAttachment, access);
        assertEquals(attachment, json(replayAttachment).get(0).path("attachments").get(0).path("id").asLong());
        long unbound = insertAttachment(user, "unbound.txt", "text/plain");
        var rollbackFirst = Map.of("title", "回滚附件", "start_at", "2027-01-03T10:00:00+08:00", "attachment_ids", List.of(unbound));
        assertEquals(422, send(HttpMethod.POST, "/events/batch", Map.of("request_id", "batch-request-attachment-failure-123", "events", List.of(rollbackFirst, invalid)), access).getStatusCode().value());
        assertNull(jdbc.queryForObject("SELECT event_id FROM attachments WHERE id=?", Long.class, unbound));
    }

    @Test
    void eventsCrudTimezoneRangeRecurrenceSkipAndOwnership() throws Exception {
        long firstId = createUser("13800139008");
        long secondId = createUser("13800139009");
        String firstToken = token(firstId, null, Instant.now().plusSeconds(3600), true);
        String secondToken = token(secondId, null, Instant.now().plusSeconds(3600), true);
        Map<String, Object> eventBody = Map.of(
                "title", "  planning  ", "start_at", "2026-12-08T09:30:00+08:00",
                "notes", "notes", "place_name", "office", "address", "Hangzhou",
                "latitude", 30.25, "longitude", 120.17,
                "recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 4, "ignored", "compat"),
                "reminder_minutes", 15);
        ResponseEntity<String> created = send(HttpMethod.POST, "/events", eventBody, firstToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode event = json(created);
        long eventId = event.path("id").asLong();
        assertEquals("planning", event.path("title").asText());
        assertEquals("week", event.path("recurrence").path("unit").asText());
        assertFalse(event.path("recurrence").has("ignored"));
        assertEquals(30.25, event.path("latitude").asDouble());

        assertEquals(1, json(get("/events?start=2026-12-08T00:00:00Z&end=2026-12-09T00:00:00Z", firstToken)).size());
        assertEquals(0, json(get("/events?start=2026-12-09T00:00:00Z", firstToken)).size());
        assertEquals(0, json(get("/events", secondToken)).size());

        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-02-30"), firstToken).getStatusCode().value());
        assertEquals("[]", json(get("/events", firstToken)).get(0).path("skipped_dates").toString());
        ResponseEntity<String> skipped = send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-15"), firstToken);
        assertEquals(200, skipped.getStatusCode().value());
        assertTrue(json(get("/events", firstToken)).get(0).path("skipped_dates").toString().contains("2026-12-15"));
        send(HttpMethod.POST, "/events/" + eventId + "/skip", Map.of("date", "2026-12-15", "skipped", false), firstToken);
        assertEquals("[]", json(get("/events", firstToken)).get(0).path("skipped_dates").toString());

        assertEquals(404, send(HttpMethod.PUT, "/events/" + eventId, eventBody, secondToken).getStatusCode().value());
        assertEquals(404, send(HttpMethod.DELETE, "/events/" + eventId, null, secondToken).getStatusCode().value());
        Map<String, Object> blankPlace = Map.of("title", "optional place", "start_at", "2026-12-08T01:30:00Z", "place_name", "   ");
        ResponseEntity<String> optionalPlace = send(HttpMethod.POST, "/events", blankPlace, firstToken);
        assertEquals(200, optionalPlace.getStatusCode().value(), optionalPlace.getBody());
        assertTrue(json(optionalPlace).path("place_name").isNull());
        assertTrue(json(optionalPlace).path("latitude").isNull());
        // Coordinates without a name, or only one coordinate, remain invalid.
        assertEquals(422, send(HttpMethod.POST, "/events",
                Map.of("title", "partial coords", "start_at", "2026-12-08T01:30:00Z", "latitude", 30.25),
                firstToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId,
                Map.of("title", "updated", "start_at", "2026-12-08T01:30:00Z", "place_name", "office", "latitude", 30.25, "longitude", 120.17), firstToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.DELETE, "/events/" + eventId, null, firstToken).getStatusCode().value());
    }

    @Test
    void eventAttachmentsBindReplacePreserveClearAndDelete() throws Exception {
        long userId = createUser("13800139101");
        long otherId = createUser("13800139102");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        long photo = insertAttachment(userId, "photo.jpg", "image/jpeg");
        long document = insertAttachment(userId, "contract.pdf", "application/pdf");

        ResponseEntity<String> created = send(HttpMethod.POST, "/events",
                eventAttachmentBody(List.of(photo, document)), accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        JsonNode event = json(created);
        long eventId = event.path("id").asLong();
        assertEquals(2, event.path("attachments").size());
        assertTrue(event.path("attachments").get(0).path("image").asBoolean());
        assertTrue(event.path("attachments").get(0).path("url").isNull());
        assertEquals("contract.pdf", event.path("attachments").get(1).path("file_name").asText());

        JsonNode listed = json(get("/events", accessToken)).get(0);
        assertEquals(2, listed.path("attachments").size());

        // Old clients do not send attachment_ids: PUT must preserve them.
        JsonNode preserved = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(null), accessToken));
        assertEquals(2, preserved.path("attachments").size());

        // Explicit [] removes every attachment and queues its object.
        JsonNode cleared = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of()), accessToken));
        assertEquals(0, cleared.path("attachments").size());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE event_id=?", Integer.class, eventId));
        assertEquals(2, jdbc.queryForObject(
                "SELECT COUNT(*) FROM attachment_object_cleanups WHERE object_key LIKE 'attachments/users/%'",
                Integer.class));

        long replacement = insertAttachment(userId, "note.txt", "text/plain");
        JsonNode replaced = json(send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of(replacement)), accessToken));
        assertEquals(1, replaced.path("attachments").size());

        long foreign = insertAttachment(otherId, "foreign.pdf", "application/pdf");
        assertEquals(422, send(HttpMethod.PUT, "/events/" + eventId,
                eventAttachmentBody(List.of(foreign)), accessToken).getStatusCode().value());

        List<Long> six = java.util.stream.LongStream.range(0, 6)
                .mapToObj(index -> insertAttachment(userId, "many-" + index + ".txt", "text/plain"))
                .toList();
        assertEquals(422, send(HttpMethod.POST, "/events",
                eventAttachmentBody(six), accessToken).getStatusCode().value());

        assertEquals(200, send(HttpMethod.DELETE, "/events/" + eventId, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE event_id=?", Integer.class, eventId));
    }

    @Test
    void todoAttachmentsCreatePatchClearDeleteAndIsolation() throws Exception {
        long userId = createUser("13800139103");
        long otherId = createUser("13800139104");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        long first = insertAttachment(userId, "todo.jpg", "image/jpeg");

        ResponseEntity<String> created = send(HttpMethod.POST, "/todos",
                Map.of("title", "with attachment", "completed", false, "attachment_ids", List.of(first)), accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        long todoId = json(created).path("id").asLong();
        assertEquals(1, json(created).path("attachments").size());

        // Attachment-only PATCH must not be swallowed by the empty-update path.
        JsonNode cleared = json(send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of()), accessToken));
        assertEquals(0, cleared.path("attachments").size());
        assertEquals("with attachment", cleared.path("title").asText());
        assertEquals(1, jdbc.queryForObject(
                "SELECT COUNT(*) FROM attachment_object_cleanups WHERE object_key LIKE 'attachments/users/%'",
                Integer.class));

        JsonNode preserved = json(rawPatchNull("/todos/" + todoId, "attachment_ids", accessToken));
        assertEquals(0, preserved.path("attachments").size());

        long second = insertAttachment(userId, "todo.pdf", "application/pdf");
        JsonNode bound = json(send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of(second)), accessToken));
        assertEquals(1, bound.path("attachments").size());
        assertEquals(409, send(HttpMethod.DELETE, "/attachments/" + second, null, accessToken).getStatusCode().value());

        long unbound = insertAttachment(userId, "unused.txt", "text/plain");
        assertEquals(200, send(HttpMethod.DELETE, "/attachments/" + unbound, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE id=?", Integer.class, unbound));

        long foreign = insertAttachment(otherId, "other.pdf", "application/pdf");
        assertEquals(422, send(HttpMethod.PATCH, "/todos/" + todoId,
                Map.of("attachment_ids", List.of(foreign)), accessToken).getStatusCode().value());
        assertEquals(404, get("/attachments/" + second + "/url", token(otherId, null,
                Instant.now().plusSeconds(3600), true)).getStatusCode().value());
        assertEquals(503, get("/attachments/" + second + "/url", accessToken).getStatusCode().value());
        assertEquals(503, send(HttpMethod.POST, "/attachments/upload-url",
                Map.of("file_name", "a.pdf", "content_type", "application/pdf", "size_bytes", 100),
                accessToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.DELETE, "/todos/" + todoId, null, accessToken).getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE todo_id=?", Integer.class, todoId));
    }

    @Test
    void accountDeletionQueuesAttachmentObjectsBeforeRemovingRows() throws Exception {
        long userId = createUser("13800139105");
        long eventId = jdbc.queryForObject("INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at) "
                + "VALUES (?, 'owned', now(),'[]',now(),now()) RETURNING id", Long.class, userId);
        insertAttachment(userId, "bound.pdf", "application/pdf", eventId, null);
        insertAttachment(userId, "loose.jpg", "image/jpeg");
        jdbc.update("INSERT INTO attachment_upload_intents(id,user_id,object_key,file_name,content_type,expected_size,expires_at) "
                + "VALUES ('attachment-intent-1',?,'attachments/staging/1/pending.upload','pending.jpg','image/jpeg',20,now()+interval '5 minutes')",
                userId);
        HttpHeaders headers = bearer(token(userId, null, Instant.now().plusSeconds(3600), true));
        ResponseEntity<String> response = http.exchange(uri("/auth/account"), HttpMethod.DELETE,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachments WHERE user_id=?", Integer.class, userId));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM attachment_upload_intents WHERE user_id=?", Integer.class, userId));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM attachment_object_cleanups", Integer.class));
    }

    private Map<String, Object> eventAttachmentBody(List<Long> attachmentIds) {
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "with attachments");
        body.put("start_at", "2026-12-08T09:30:00+08:00");
        body.put("place_name", "office");
        body.put("latitude", 30.25);
        body.put("longitude", 120.17);
        if (attachmentIds != null) body.put("attachment_ids", attachmentIds);
        return body;
    }

    private long insertAttachment(long userId, String fileName, String contentType) {
        return insertAttachment(userId, fileName, contentType, null, null);
    }

    private long insertAttachment(long userId, String fileName, String contentType, Long eventId, Long todoId) {
        String uploadId = java.util.UUID.randomUUID().toString();
        String objectKey = "attachments/users/" + userId + "/" + uploadId + ".bin";
        return jdbc.queryForObject("INSERT INTO attachments(user_id,event_id,todo_id,upload_id,object_key,file_name,content_type,size_bytes,created_at) "
                + "VALUES (?,?,?,?,?,?,?,100,now()) RETURNING id", Long.class,
                userId, eventId, todoId, uploadId, objectKey, fileName, contentType);
    }

    @Test
    void nicknameUpdateTrimsAndEnforcesThreeDayCooldown() throws Exception {
        long userId = createUser("13800139010");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> changed = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "  小明  "), accessToken);
        assertEquals(200, changed.getStatusCode().value());
        assertEquals("小明", json(changed).path("nickname").asText());
        ResponseEntity<String> cooldown = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "小红"), accessToken);
        assertEquals(429, cooldown.getStatusCode().value());
        ResponseEntity<String> tooLong = send(HttpMethod.PATCH, "/auth/profile/nickname",
                Map.of("nickname", "这是一个超过二十个字符长度的昵称字段请继续补充几个字"), token(createUser("13800139011"), null, Instant.now().plusSeconds(3600), true));
        assertEquals(422, tooLong.getStatusCode().value());
    }

    @Test
    void concurrentNicknameChangesCannotBypassCooldown() throws Exception {
        long userId = createUser("13800139018");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> {
                ready.countDown(); start.await();
                return send(HttpMethod.PATCH, "/auth/profile/nickname", Map.of("nickname", "First"), accessToken);
            });
            var second = executor.submit(() -> {
                ready.countDown(); start.await();
                return send(HttpMethod.PATCH, "/auth/profile/nickname", Map.of("nickname", "Second"), accessToken);
            });
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            var statuses = List.of(first.get(15, TimeUnit.SECONDS).getStatusCode().value(), second.get(15, TimeUnit.SECONDS).getStatusCode().value());
            assertTrue(statuses.contains(200), statuses.toString());
            assertTrue(statuses.contains(429), statuses.toString());
        }
    }

    @Test
    void realNameRejectsBlankNameBeforeContactingProvider() {
        long userId = createUser("13800139019");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        var response = send(HttpMethod.POST, "/auth/realname",
                Map.of("real_name", "   ", "id_number", "11010519491231002X", "meta_info", Map.of("device", "test")), accessToken);
        assertEquals(422, response.getStatusCode().value());
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM real_name_verifications WHERE user_id=?", Integer.class, userId));
    }

    @Test
    void personalApisRejectMissingCredentialsButVersionRemainsPublic() {
        assertEquals(401,send(HttpMethod.GET,"/me/tenants",null,null).getStatusCode().value());
        assertEquals(401,send(HttpMethod.GET,"/me/tenants/requests",null,null).getStatusCode().value());
        assertEquals(401,send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TENANT01","personnel_number","S-1"),null).getStatusCode().value());
        assertEquals(401,send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token","anything"),null).getStatusCode().value());
        assertEquals(200,send(HttpMethod.GET,"/app/version?platform=android",null,null).getStatusCode().value());
    }

    @Test
    void missingTimezoneAndInvalidLocationKeep422DetailShape() throws Exception {
        long userId = createUser("13800139007");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        ResponseEntity<String> noTimezone = send(HttpMethod.POST, "/todos", Map.of(
                "title", "bad date", "due_at", "2026-12-08T09:30:00"), accessToken);
        assertEquals(422, noTimezone.getStatusCode().value());
        assertTrue(json(noTimezone).path("detail").isArray());
        assertEquals("body", json(noTimezone).path("detail").get(0).path("loc").get(0).asText());
        ResponseEntity<String> halfLocation = send(HttpMethod.POST, "/todos", Map.of(
                "title", "bad location", "place_name", "office"), accessToken);
        assertEquals(422, halfLocation.getStatusCode().value());
        assertTrue(json(halfLocation).path("detail").isArray());
    }

    @Test
    void eventAndTodoListsAreBoundedAndOrderedWithStablePagination() throws Exception {
        long userId = createUser("13800139101");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        for (int i = 1; i <= 3; i++) {
            ResponseEntity<String> created = send(HttpMethod.POST, "/events", Map.of(
                    "title", "event-" + i, "start_at", "2026-03-0" + i + "T10:00:00+08:00",
                    "place_name", "office", "latitude", 30.0, "longitude", 120.0), accessToken);
            assertEquals(200, created.getStatusCode().value(), created.getBody());
        }
        ResponseEntity<String> firstPage = get("/events?limit=2&offset=0", accessToken);
        assertEquals(2, json(firstPage).size());
        assertEquals("3", firstPage.getHeaders().getFirst("X-Total-Count"));
        assertEquals("true", firstPage.getHeaders().getFirst("X-Has-More"));
        assertEquals("event-1", json(firstPage).get(0).path("title").asText());
        assertEquals("event-2", json(firstPage).get(1).path("title").asText());
        ResponseEntity<String> lastPage = get("/events?limit=2&offset=2", accessToken);
        assertEquals(1, json(lastPage).size());
        assertEquals("false", lastPage.getHeaders().getFirst("X-Has-More"));
        assertEquals(3, json(get("/events", accessToken)).size());
        assertEquals(422, get("/events?limit=0", accessToken).getStatusCode().value());
        assertEquals(422, get("/events?offset=-1", accessToken).getStatusCode().value());

        for (int i = 1; i <= 3; i++) {
            assertEquals(200, send(HttpMethod.POST, "/todos",
                    Map.of("title", "todo-" + i, "completed", false), accessToken).getStatusCode().value());
        }
        ResponseEntity<String> todos = get("/todos?limit=1", accessToken);
        assertEquals(1, json(todos).size());
        assertEquals("3", todos.getHeaders().getFirst("X-Total-Count"));
        assertEquals("true", todos.getHeaders().getFirst("X-Has-More"));
    }

    @Test
    void longStoredNotesRemainReadableButNewNotesAreBounded() throws Exception {
        long userId = createUser("13800139102");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        String longNotes = "x".repeat(6000);
        jdbc.update("INSERT INTO events(user_id,title,start_at,notes,skipped_dates,created_at,updated_at) VALUES (?, 'legacy', now(), ?, '[]', now(), now())",
                userId, longNotes);
        ResponseEntity<String> read = get("/events", accessToken);
        assertEquals(200, read.getStatusCode().value(), read.getBody());
        assertEquals(6000, json(read).get(0).path("notes").asText().length());

        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "new"); body.put("start_at", "2026-05-01T10:00:00+08:00");
        body.put("place_name", "office"); body.put("latitude", 30.0); body.put("longitude", 120.0);
        body.put("notes", "y".repeat(4001));
        ResponseEntity<String> tooLong = send(HttpMethod.POST, "/events", body, accessToken);
        assertEquals(422, tooLong.getStatusCode().value(), tooLong.getBody());
        assertEquals("body", json(tooLong).path("detail").get(0).path("loc").get(0).asText());
        assertEquals("notes", json(tooLong).path("detail").get(0).path("loc").get(1).asText());
        body.put("notes", "y".repeat(4000));
        assertEquals(200, send(HttpMethod.POST, "/events", body, accessToken).getStatusCode().value());
    }

    @Test
    void accountDeletionDefersStagingAvatarCleanupUntilUploadAuthorizationExpires() throws Exception {
        long userId = createUser("13800139103");
        jdbc.update("UPDATE users SET avatar_key='avatars/users/3/current.jpg' WHERE id=?", userId);
        jdbc.update("INSERT INTO avatar_upload_intents(id,user_id,object_key,expected_size,expires_at) VALUES ('defer-1',?,'avatars/staging/3/pending.upload',10,now()+interval '5 minutes')", userId);
        OffsetDateTime intentExpiry = jdbc.queryForObject(
                "SELECT expires_at FROM avatar_upload_intents WHERE id='defer-1'", OffsetDateTime.class);
        HttpHeaders headers = bearer(token(userId, null, Instant.now().plusSeconds(3600), true));
        ResponseEntity<String> response = http.exchange(uri("/auth/account"), HttpMethod.DELETE,
                new HttpEntity<>(null, headers), String.class);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM avatar_object_cleanups", Integer.class));
        OffsetDateTime staging = jdbc.queryForObject("SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key=?",
                OffsetDateTime.class, "avatars/staging/3/pending.upload");
        assertTrue(staging.isAfter(intentExpiry), staging + " must be after " + intentExpiry);
        OffsetDateTime current = jdbc.queryForObject("SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key=?",
                OffsetDateTime.class, "avatars/users/3/current.jpg");
        assertTrue(current.isBefore(OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(10)));
    }

    @Test
    void avatarCleanupClaimsOnlyDueTasksAndLeasesThem() {
        jdbc.update("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) VALUES ('due',0,now()-interval '1 minute',now()),('future',0,now()+interval '1 hour',now())");
        OffsetDateTime futureBefore = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='future'", OffsetDateTime.class);
        var claimed = avatarCleanups.claimDue(300, 100);
        assertTrue(claimed.stream().anyMatch(task -> "due".equals(task.key())));
        assertFalse(claimed.stream().anyMatch(task -> "future".equals(task.key())));
        OffsetDateTime dueAfter = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='due'", OffsetDateTime.class);
        assertTrue(dueAfter.isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(200)));
        OffsetDateTime futureAfter = jdbc.queryForObject(
                "SELECT next_attempt_at FROM avatar_object_cleanups WHERE object_key='future'", OffsetDateTime.class);
        assertEquals(futureBefore.toInstant(), futureAfter.toInstant());
    }

    @Test
    void phoneChangeRevokesExistingSessionsAndDisableReenableCannotRestoreThem() throws Exception {
        long userId = createUser("13800139104");
        String oldPhone = "13800139104", newPhone = "13800139105";
        String oldToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        assertEquals(200, get("/todos", oldToken).getStatusCode().value());

        String currentKey = hmac("phone-change-current:" + userId + ":" + oldPhone);
        String newKey = hmac("phone-change-new:" + userId + ":" + newPhone);
        OffsetDateTime challengeExpiry = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(300);
        jdbc.update("INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES (?,?,?,0),(?,?,?,0)",
                currentKey, hmac(currentKey + ":111111"), challengeExpiry,
                newKey, hmac(newKey + ":222222"), challengeExpiry);
        ResponseEntity<String> changed = send(HttpMethod.POST, "/auth/phone-change/verify",
                Map.of("phone", newPhone, "current_code", "111111", "new_code", "222222"), oldToken);
        assertEquals(200, changed.getStatusCode().value(), changed.getBody());
        assertEquals(newPhone, jdbc.queryForObject("SELECT phone FROM users WHERE id=?", String.class, userId));
        assertEquals(401, get("/todos", oldToken).getStatusCode().value());

        String beforeDisable = versionedToken(userId, userTokenVersions.currentVersion(userId));
        assertEquals(200, get("/todos", beforeDisable).getStatusCode().value());
        userTokenVersions.invalidateAll(userId);
        jdbc.update("UPDATE users SET disabled=true WHERE id=?", userId);
        ResponseEntity<String> disabled = get("/todos", beforeDisable);
        assertEquals(403, disabled.getStatusCode().value());
        assertEquals("account_disabled", json(disabled).path("code").asText());
        jdbc.update("UPDATE users SET disabled=false WHERE id=?", userId);
        assertEquals(401, get("/todos", beforeDisable).getStatusCode().value(),
                "re-enabling must not resurrect a token issued before the disable");
        String fresh = versionedToken(userId, userTokenVersions.currentVersion(userId));
        assertEquals(200, get("/todos", fresh).getStatusCode().value());

        ResponseEntity<String> missing = send(HttpMethod.GET, "/todos", null, null);
        assertEquals(401, missing.getStatusCode().value());
        assertEquals("unauthenticated", json(missing).path("code").asText());
    }

    @Test
    void skipDatesAreValidatedBoundedAndReconciledOnRuleChange() throws Exception {
        long userId = createUser("13800139106");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        var body = new java.util.LinkedHashMap<String, Object>();
        body.put("title", "weekly"); body.put("start_at", "2026-12-08T09:30:00+08:00");
        body.put("place_name", "office"); body.put("latitude", 30.0); body.put("longitude", 120.0);
        body.put("recurrence", Map.of("interval", 1, "unit", "week", "end_type", "count", "end_value", 4));
        ResponseEntity<String> created = send(HttpMethod.POST, "/events", body, accessToken);
        assertEquals(200, created.getStatusCode().value(), created.getBody());
        long eventId = json(created).path("id").asLong();

        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-16"), accessToken).getStatusCode().value());
        assertEquals(422, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2027-02-01"), accessToken).getStatusCode().value());
        assertEquals(200, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-15"), accessToken).getStatusCode().value());

        body.put("recurrence", Map.of("interval", 1, "unit", "month", "end_type", "date", "end_value", "2026-12-31"));
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId, body, accessToken).getStatusCode().value());
        assertEquals("[]", json(get("/events", accessToken)).get(0).path("skipped_dates").toString(),
                "skip dates that are not occurrences of the new rule must be dropped");

        body.put("recurrence", Map.of("interval", 1, "unit", "day", "end_type", "date", "end_value", "2029-12-31"));
        assertEquals(200, send(HttpMethod.PUT, "/events/" + eventId, body, accessToken).getStatusCode().value());
        jdbc.update("UPDATE events SET skipped_dates=? WHERE id=?", "[\"2026-12-15\",\"bogus\"]", eventId);
        assertEquals(200, send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2026-12-20"), accessToken).getStatusCode().value());
        JsonNode normalized = json(get("/events", accessToken)).get(0).path("skipped_dates");
        assertEquals("[\"2026-12-15\",\"2026-12-20\"]", normalized.toString());

        java.util.List<String> many = new java.util.ArrayList<>();
        LocalDate date = LocalDate.parse("2026-01-01");
        for (int i = 0; i < 500; i++) many.add(date.plusDays(i).toString());
        jdbc.update("UPDATE events SET skipped_dates=? WHERE id=?", objectMapper.writeValueAsString(many), eventId);
        ResponseEntity<String> capped = send(HttpMethod.POST, "/events/" + eventId + "/skip",
                Map.of("date", "2028-06-01"), accessToken);
        assertEquals(422, capped.getStatusCode().value());
        assertTrue(json(capped).path("detail").asText().contains("上限") || json(capped).path("detail").get(0).path("msg").asText().contains("上限"));
    }

    @Test
    void otpSendStateAllowsRetryAfterProviderFailureWithoutBypassingCooldown() {
        String ip = "198.51.100.77", subject = "13800139107";
        var first = verificationChallenges.reserve("sms", subject, ip, "123456");
        assertEquals(429, assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> verificationChallenges.reserve("sms", subject, ip, "654321")).getStatusCode().value());
        verificationChallenges.failSend(first);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM verification_sends WHERE ip_key=?",
                Integer.class, verificationChallenges.digest(ip)));
        var retry = verificationChallenges.reserve("sms", subject, ip, "654321");
        assertNotNull(retry);
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM verification_sends WHERE ip_key=?",
                Integer.class, verificationChallenges.digest(ip)),
                "the failed attempt must keep counting toward the per-IP abuse budget");
        assertEquals(429, assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> verificationChallenges.reserve("sms", subject, ip, "111111")).getStatusCode().value(),
                "a successful retry must keep the 60s cooldown");
    }

    @Test
    void concurrentOtpRequestsCannotBothReserveASend() throws Exception {
        String ip = "198.51.100.78", subject = "13800139108";
        CountDownLatch ready = new CountDownLatch(2), start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var tasks = List.of(
                    executor.submit(() -> reserveStatus(ready, start, subject, ip)),
                    executor.submit(() -> reserveStatus(ready, start, subject, ip)));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            var statuses = List.of(tasks.get(0).get(15, TimeUnit.SECONDS), tasks.get(1).get(15, TimeUnit.SECONDS));
            assertTrue(statuses.contains(200), statuses.toString());
            assertTrue(statuses.contains(429), statuses.toString());
        }
    }

    @Test
    void consentUpdatesOnlyForwardAndKeepsServerRecordOnStaleRetry() throws Exception {
        long userId = createUser("13800139109");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        OffsetDateTime accepted = OffsetDateTime.now(ZoneOffset.UTC);
        ResponseEntity<String> first = send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken);
        assertEquals(200, first.getStatusCode().value(), first.getBody());
        assertEquals(true, json(first).path("updated").asBoolean());
        assertEquals("2.2", jdbc.queryForObject("SELECT legal_policy_version FROM users WHERE id=?", String.class, userId));

        ResponseEntity<String> stale = send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "1.0", "age_confirmed", true,
                "accepted_at", accepted.minusDays(30).toString()), accessToken);
        assertEquals(200, stale.getStatusCode().value(), stale.getBody());
        assertEquals(false, json(stale).path("updated").asBoolean());
        assertEquals("2.2", jdbc.queryForObject("SELECT legal_policy_version FROM users WHERE id=?", String.class, userId));

        assertEquals(422, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "x".repeat(33), "age_confirmed", true,
                "accepted_at", accepted.toString()), accessToken).getStatusCode().value());
        assertEquals(422, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", false,
                "accepted_at", accepted.toString()), accessToken).getStatusCode().value());
        assertEquals(401, send(HttpMethod.POST, "/auth/consent", Map.of(
                "legal_policy_version", "2.2", "age_confirmed", true,
                "accepted_at", accepted.toString()), null).getStatusCode().value());
    }

    @Test
    void historicalBadRecurrenceRowsRemainReadable() throws Exception {
        long userId = createUser("13800139110");
        String accessToken = token(userId, null, Instant.now().plusSeconds(3600), true);
        jdbc.update("INSERT INTO events(user_id,title,start_at,recurrence,skipped_dates,created_at,updated_at) "
                        + "VALUES (?, 'legacy', '2026-01-03T00:00:00Z', ?, '[\"2026-01-01\",\"bogus\"]', now(), now())",
                userId, "{\"interval\":1,\"unit\":\"day\",\"end_type\":\"date\",\"end_value\":\"2026-01-01\"}");
        ResponseEntity<String> response = get("/events", accessToken);
        assertEquals(200, response.getStatusCode().value(), response.getBody());
        assertEquals("legacy", json(response).get(0).path("title").asText());
    }

    @Test
    void adminDisableReenableInvalidatesOldTokensButNotFreshlyIssuedOnes() throws Exception {
        String username = "admin-ver-" + System.nanoTime();
        long adminId = jdbc.queryForObject(
                "INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES (?,?, 'super_admin', null, false) RETURNING id",
                Long.class, username, com.chronocloud.chronoflow.common.security.PasswordHash.encode("admin-pass-123"));
        ResponseEntity<String> login = post("/admin/login", Map.of("username", username, "password", "admin-pass-123"));
        assertEquals(200, login.getStatusCode().value(), login.getBody());
        String oldToken = json(login).path("access_token").asText();
        Jwt oldJwt = jwtDecoder.decode(oldToken);
        assertEquals(0L, ((Number) oldJwt.getClaim("ver")).longValue());
        assertEquals(200, get("/admin/me", oldToken).getStatusCode().value());

        adminTokenVersions.invalidateAll(adminId);
        jdbc.update("UPDATE admin_accounts SET disabled=true WHERE id=?", adminId);
        ResponseEntity<String> disabled = get("/admin/me", oldToken);
        assertEquals(403, disabled.getStatusCode().value(), disabled.getBody());
        assertEquals("account_disabled", json(disabled).path("code").asText());
        jdbc.update("UPDATE admin_accounts SET disabled=false WHERE id=?", adminId);
        ResponseEntity<String> stale = get("/admin/me", oldToken);
        assertEquals(401, stale.getStatusCode().value(), stale.getBody());
        assertEquals("unauthenticated", json(stale).path("code").asText());

        ResponseEntity<String> relogin = post("/admin/login", Map.of("username", username, "password", "admin-pass-123"));
        assertEquals(200, relogin.getStatusCode().value(), relogin.getBody());
        String freshToken = json(relogin).path("access_token").asText();
        assertEquals(1L, ((Number) jwtDecoder.decode(freshToken).getClaim("ver")).longValue());
        assertEquals(200, get("/admin/me", freshToken).getStatusCode().value());

        // Both version ledgers survive the expiry sweep used by logout.
        jdbc.update("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES ('av:999:1', now()-interval '1 day'),('uv:999:1', now()-interval '1 day')");
        authMapper.deleteExpiredTokens();
        assertEquals(2, jdbc.queryForObject(
                "SELECT count(*) FROM revoked_user_tokens WHERE token_hash IN ('av:999:1','uv:999:1')", Integer.class));
    }

    private int reserveStatus(CountDownLatch ready, CountDownLatch start, String subject, String ip) throws Exception {
        ready.countDown();
        assertTrue(start.await(5, TimeUnit.SECONDS));
        try {
            verificationChallenges.reserve("sms", subject, ip, "123456");
            return 200;
        } catch (org.springframework.web.server.ResponseStatusException exception) {
            return exception.getStatusCode().value();
        }
    }

    private String versionedToken(long userId, long version) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().id("ver-" + userId + "-" + System.nanoTime())
                .subject(Long.toString(userId)).claim("type", "user").claim("ver", version)
                .issuedAt(now).expiresAt(now.plusSeconds(3600));
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build())).getTokenValue();
    }

    private ResponseEntity<String> concurrentPatch(CountDownLatch ready, CountDownLatch start, long id,
                                                    Map<String, Object> body, String accessToken) throws Exception {
        ready.countDown();
        assertTrue(start.await(5, TimeUnit.SECONDS));
        return send(HttpMethod.PATCH, "/todos/" + id, body, accessToken);
    }

    private ResponseEntity<String> submitJoinAtBarrier(CountDownLatch ready,CountDownLatch start,String lookupToken,String accessToken) throws Exception {
        ready.countDown();assertTrue(start.await(5,TimeUnit.SECONDS));return send(HttpMethod.POST,"/me/tenants/join",Map.of("lookup_token",lookupToken),accessToken);
    }

    private ResponseEntity<String> submitLookupAtBarrier(CountDownLatch ready,CountDownLatch start,String accessToken) throws Exception {
        ready.countDown();assertTrue(start.await(5,TimeUnit.SECONDS));return send(HttpMethod.POST,"/me/tenants/lookup",Map.of("tenant_code","TLOOKUP01","personnel_number","S-RACE"),accessToken);
    }

    private ResponseEntity<String> rawPatchNull(String path, String field, String accessToken) {
        HttpHeaders headers = bearer(accessToken);
        headers.setContentType(MediaType.APPLICATION_JSON);
        String json = "{\"" + field + "\":null}";
        return http.exchange(uri(path), HttpMethod.PATCH, new HttpEntity<>(json, headers), String.class);
    }

    private ResponseEntity<String> get(String path, String accessToken) {
        return http.exchange(uri(path), HttpMethod.GET, new HttpEntity<>(bearer(accessToken)), String.class);
    }

    private ResponseEntity<String> post(String path, Object body) {
        return send(HttpMethod.POST, path, body, null);
    }

    private ResponseEntity<String> postAs(String path,Object body,String accessToken) {
        return send(HttpMethod.POST,path,body,accessToken);
    }

    private ResponseEntity<String> send(HttpMethod method, String path, Object body, String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (accessToken != null) headers.setBearerAuth(accessToken);
        return http.exchange(uri(path), method, new HttpEntity<>(body, headers), String.class);
    }

    private HttpHeaders bearer(String accessToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(accessToken);
        return headers;
    }

    private String uri(String path) { return "http://localhost:" + port + path; }

    private JsonNode json(ResponseEntity<String> response) throws Exception {
        return objectMapper.readTree(response.getBody());
    }

    private Map<String, Object> verifyBody(String phone, String code) {
        return Map.of("phone", phone, "code", code, "age_confirmed", true, "legal_policy_version", "2.1");
    }


    // ---- 2026-12-10 review fixes: tenant scoping/paging, admin links, claim limits, SMS outbox ----

    @Autowired com.chronocloud.chronoflow.platform.repository.PlatformTenantRepository platformTenants;
    @Autowired com.chronocloud.chronoflow.department.service.SmsOutboxService smsOutbox;
    @Autowired com.chronocloud.chronoflow.auth.service.VerificationChallengeService verificationChallenges;

    private long insertTenant(String slug,String name) {
        return jdbc.queryForObject("INSERT INTO tenants(slug,name) VALUES (?,?) RETURNING id",Long.class,slug,name);
    }
    private long insertOrganization(long tenant,Long parent,String name) {
        return jdbc.queryForObject("INSERT INTO organizations(tenant_id,parent_id,name) VALUES (?,?,?) RETURNING id",Long.class,tenant,parent,name);
    }
    private long insertPerson(long tenant,String number,String name) {
        return jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,?,?) RETURNING id",Long.class,tenant,number,name);
    }
    private void insertMembership(long tenant,long organization,long person,String role) {
        jdbc.update("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (?,?,?,?)",tenant,organization,person,role);
    }
    private long scopedManager(long tenant,long organization) {
        long adminId=createAdmin("tenant_admin",tenant,false);
        long person=insertPerson(tenant,"admin-"+adminId,"Manager");
        insertMembership(tenant,organization,person,"manager");
        return adminId;
    }

    @Test
    void tenantMembershipAndJoinRequestPagingRespectScope() throws Exception {
        long tenant=insertTenant("membership-page","Membership Page");
        long adminId=createAdmin("tenant_admin",tenant);
        String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        long root=insertOrganization(tenant,null,"Root");
        long outside=insertOrganization(tenant,null,"Outside");
        long p1=insertPerson(tenant,"P-1","One");
        long p2=insertPerson(tenant,"P-2","Two");
        long p4=insertPerson(tenant,"P-4","Four");
        insertMembership(tenant,root,p1,"member");
        insertMembership(tenant,root,p2,"member");
        insertMembership(tenant,outside,p2,"member");
        insertMembership(tenant,outside,p4,"member");

        JsonNode firstPage=json(get("/tenant/memberships?page=1&size=2",admin));
        assertEquals(4,firstPage.path("total").asInt());
        assertEquals(2,firstPage.path("items").size());
        JsonNode secondPage=json(get("/tenant/memberships?page=2&size=2",admin));
        assertEquals(2,secondPage.path("items").size());
        assertNotEquals(firstPage.path("items").get(0).path("id").asLong(),secondPage.path("items").get(0).path("id").asLong());

        long managerId=scopedManager(tenant,root);
        String manager=token(managerId,"admin",Instant.now().plusSeconds(3600),true);
        JsonNode scoped=json(get("/tenant/memberships?page=1&size=50",manager));
        assertEquals(3,scoped.path("total").asInt(),"组织负责人只应看到管理范围内的成员关系（含本人）");
        assertEquals("managed",scoped.path("scope").asText());
        assertTrue(scoped.path("items").findValuesAsText("organization_name").stream().allMatch("Root"::equals));
        assertEquals(404,get("/tenant/memberships?organization_id="+outside,manager).getStatusCode().value());

        long u1=createUser("13800139001"),u2=createUser("13800139002"),u3=createUser("13800139003");
        long r1=jdbc.queryForObject("INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES (?,?,?,'pending') RETURNING id",Long.class,tenant,p1,u1);
        long r2=jdbc.queryForObject("INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES (?,?,?,'pending') RETURNING id",Long.class,tenant,p2,u2);
        jdbc.update("INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES (?,?,?,'pending')",tenant,p4,u3);

        JsonNode managerQueue=json(get("/tenant/join-requests?status=pending&page=1&size=50",manager));
        assertEquals(1,managerQueue.path("total").asInt(),"部分范围申请对负责人不可审核，因此不出现在待审核队列");
        assertEquals(p1,managerQueue.path("items").get(0).path("person").path("id").asLong());
        JsonNode adminQueue=json(get("/tenant/join-requests?status=pending&page=1&size=2",admin));
        assertEquals(3,adminQueue.path("total").asInt());
        assertEquals(2,adminQueue.path("items").size());

        assertEquals(200,postAs("/tenant/join-requests/"+r1+"/approve",Map.of(),manager).getStatusCode().value());
        assertEquals(404,postAs("/tenant/join-requests/"+r2+"/approve",Map.of(),manager).getStatusCode().value());
        assertEquals(200,postAs("/tenant/join-requests/"+r2+"/approve",Map.of(),admin).getStatusCode().value());
    }

    @Test
    void tenantPersonPagingOrderAndVisibilityAreConsistent() throws Exception {
        long tenant=insertTenant("person-page","Person Page");
        long adminId=createAdmin("tenant_admin",tenant);
        String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        long root=insertOrganization(tenant,null,"Root");
        long outside=insertOrganization(tenant,null,"Outside");
        long[] persons=new long[5];
        for(int i=0;i<5;i++) {
            persons[i]=insertPerson(tenant,"S-"+(i+1),"Person "+(i+1));
            if(i<4) insertMembership(tenant,root,persons[i],"member");
        }
        insertMembership(tenant,outside,persons[1],"member");
        long outsideOnly=insertPerson(tenant,"S-OUT","Outside Only");
        insertMembership(tenant,outside,outsideOnly,"member");

        JsonNode page1=json(get("/tenant/persons?page=1&size=2",admin));
        assertEquals(7,page1.path("total").asInt());
        assertEquals(2,page1.path("items").size());
        long firstId=page1.path("items").get(0).path("id").asLong(),secondId=page1.path("items").get(1).path("id").asLong();
        assertTrue(firstId<secondId,"分页必须使用稳定顺序");
        JsonNode page2=json(get("/tenant/persons?page=2&size=2",admin));
        assertTrue(page2.path("items").get(0).path("id").asLong()>secondId);
        JsonNode page3=json(get("/tenant/persons?page=3&size=2",admin));
        assertEquals(2,page3.path("items").size());

        long managerId=scopedManager(tenant,root);
        String manager=token(managerId,"admin",Instant.now().plusSeconds(3600),true);
        JsonNode visible=json(get("/tenant/persons?page=1&size=50",manager));
        assertEquals(7,visible.path("total").asInt(),"范围内至少一个组织或无组织的人员都应可见");
        JsonNode partial=json(get("/tenant/persons/"+persons[1],manager));
        assertEquals(200,get("/tenant/persons/"+persons[1],manager).getStatusCode().value(),partial.toString());
        assertEquals(1,partial.path("memberships").size(),"详情只展示管理范围内的组织");
        assertEquals(403,send(HttpMethod.PATCH,"/tenant/persons/"+persons[1],Map.of("name","Changed"),manager).getStatusCode().value(),
                "部分范围人员不可修改");
        assertEquals(200,send(HttpMethod.PATCH,"/tenant/persons/"+persons[4],Map.of("name","Renamed"),manager).getStatusCode().value(),
                "无组织人员可修改");
        String csv=json(get("/tenant/persons/export",manager)).path("csv_text").asText();
        assertTrue(csv.contains("Person 2"));
        assertTrue(csv.contains("Renamed"));
        assertFalse(csv.contains("Outside Only"),"范围外人员不得出现在导出");
    }

    @Test
    void tenantCsvRejectsOverlongFieldsAndAmbiguousOrganizations() throws Exception {
        long tenant=insertTenant("csv-validation","CSV Validation");
        long adminId=createAdmin("tenant_admin",tenant);
        String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        long root=insertOrganization(tenant,null,"Root");
        long classA=insertOrganization(tenant,root,"Class A");
        long other=insertOrganization(tenant,null,"Other");
        insertOrganization(tenant,other,"Class A");
        long classB=insertOrganization(tenant,null,"Class B");
        String longName="名".repeat(81);
        String longNumber="1".repeat(41);
        String csv="姓名,学号,组织\n"+longName+",N-1,Class B\nName,"+longNumber+",Class B\n"
                + "Ambiguous,N-3,Class A\nPath,STU-N4,Root/Class A\n";

        JsonNode preview=json(postAs("/tenant/persons/import/preview",Map.of("csv_text",csv),admin));
        assertEquals(2,preview.path("summary").path("error").asInt());
        assertEquals(1,preview.path("summary").path("ambiguous").asInt());
        assertEquals(1,preview.path("summary").path("ok").asInt());
        assertEquals("error",preview.path("rows").get(0).path("status").asText());
        assertEquals("error",preview.path("rows").get(1).path("status").asText());
        assertEquals("ambiguous",preview.path("rows").get(2).path("status").asText());

        JsonNode imported=json(postAs("/tenant/persons/import",Map.of("csv_text",csv),admin));
        assertEquals(1,imported.path("summary").path("created").asInt());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=? AND personnel_number IN ('N-1','N-2','N-3')",Integer.class,tenant));
        ResponseEntity<String> foundPerson=get("/tenant/persons?q=STU-N4",admin);
        assertEquals(1,json(foundPerson).path("items").size(),foundPerson.getBody());
        long person=json(foundPerson).path("items").get(0).path("id").asLong();
        assertEquals(classA,jdbc.queryForObject("SELECT organization_id FROM organization_memberships WHERE person_id=?",Long.class,person));
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM organization_memberships WHERE person_id=? AND organization_id=?",Integer.class,person,classB));
    }

    @Test
    void concurrentTenantDisableRejectsInFlightOrganizationWrites() throws Exception {
        long tenant=insertTenant("disable-race","Disable Race");
        long adminId=createAdmin("tenant_admin",tenant);
        String admin=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        long org=insertOrganization(tenant,null,"Root");
        CountDownLatch locked=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)) {
            var disabler=executor.submit(() -> {
                var template=new org.springframework.transaction.support.TransactionTemplate(transactionManager);
                template.executeWithoutResult(status -> {
                    jdbc.queryForObject("SELECT id FROM tenants WHERE id=? FOR UPDATE",Long.class,tenant);
                    jdbc.update("UPDATE tenants SET disabled=true WHERE id=?",tenant);
                    locked.countDown();
                    try { Thread.sleep(500); } catch (InterruptedException exception) { Thread.currentThread().interrupt(); }
                });
                return null;
            });
            assertTrue(locked.await(5,TimeUnit.SECONDS));
            var update=executor.submit(() -> send(HttpMethod.PATCH,"/tenant/orgs/"+org,Map.of("name","Renamed after disable"),admin));
            var create=executor.submit(() -> postAs("/tenant/orgs",Map.of("name","Created after disable"),admin));
            assertEquals(403,update.get(15,TimeUnit.SECONDS).getStatusCode().value(),update.get().getBody());
            assertEquals(403,create.get(15,TimeUnit.SECONDS).getStatusCode().value(),create.get().getBody());
            disabler.get(15,TimeUnit.SECONDS);
        }
        assertEquals("Root",jdbc.queryForObject("SELECT name FROM organizations WHERE id=?",String.class,org));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM organizations WHERE tenant_id=?",Integer.class,tenant));
        assertTrue(jdbc.queryForObject("SELECT disabled FROM tenants WHERE id=?",Boolean.class,tenant));
    }

    @Test
    void legacyAdminListsArePaged() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        createUser("13800139101");createUser("13800139102");
        JsonNode admins=json(get("/admin/admins?page=1&size=1",platform));
        assertTrue(admins.path("total").asInt()>=1);
        assertEquals(1,admins.path("items").size());
        assertTrue(admins.path("items").get(0).has("username"));
        JsonNode users=json(get("/admin/users?page=1&size=2",platform));
        assertTrue(users.path("total").asInt()>=2);
        assertEquals(2,users.path("items").size());
        assertTrue(users.path("items").get(0).has("phone"));
        assertEquals(422,get("/admin/admins?page=0",platform).getStatusCode().value());
        assertEquals(422,get("/admin/users?size=500",platform).getStatusCode().value());
    }

    @Test
    void platformTenantListIsPagedWithAggregateCounts() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        insertTenant("aggregate-c","Tenant C");
        long tenantB=insertTenant("aggregate-b","Tenant B");
        long tenantA=insertTenant("aggregate-a","Tenant A");
        insertPerson(tenantA,"A-1","A One");
        insertPerson(tenantA,"A-2","A Two");
        insertOrganization(tenantA,null,"A Org");
        jdbc.update("INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES ('owner-a','hash','tenant_admin',?,false)",tenantA);
        insertPerson(tenantB,"B-1","B One");

        JsonNode first=json(get("/platform/tenants?page=1&size=2",platform));
        assertEquals(3,first.path("total").asInt());
        assertEquals(2,first.path("items").size());
        JsonNode second=json(get("/platform/tenants?page=2&size=2",platform));
        assertEquals(1,second.path("items").size());
        JsonNode rowA=json(get("/platform/tenants?q=Tenant A",platform)).path("items").get(0);
        assertEquals(2,rowA.path("person_count").asInt());
        assertEquals(1,rowA.path("organization_count").asInt());
        assertEquals("owner-a",rowA.path("primary_admin_username").asText());
        assertEquals(422,get("/platform/tenants?size=500",platform).getStatusCode().value());
    }

    @Test
    void tenantAdminPersonLinkDoesNotReuseCollidingNormalPerson() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        long tenant=insertTenant("admin-link","Admin Link");
        long collidingAdmin=jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES ('colliding-admin','hash','tenant_admin',NULL,false) RETURNING id",Long.class);
        long collidingPerson=insertPerson(tenant,"admin-"+collidingAdmin,"Normal Person");

        var assigned=postAs("/platform/tenants/"+tenant+"/admin",Map.of("existing_username","colliding-admin"),platform);
        assertEquals(200,assigned.getStatusCode().value(),assigned.getBody());
        Long linked=jdbc.queryForObject("SELECT person_id FROM tenant_admin_persons WHERE admin_id=?",Long.class,collidingAdmin);
        assertNotNull(linked);
        assertNotEquals(collidingPerson,linked,"编号冲突的普通人员不得被复用为管理员");
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_person_roles WHERE person_id=? AND role='tenant_admin'",Integer.class,collidingPerson));

        platformTenants.ensureTenantAdminPerson(tenant,collidingAdmin,"colliding-admin");
        assertEquals(linked,jdbc.queryForObject("SELECT person_id FROM tenant_admin_persons WHERE admin_id=?",Long.class,collidingAdmin));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_person_roles WHERE person_id=? AND role='tenant_admin'",Integer.class,linked));

        long legacyAdmin=jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES ('legacy-owner','hash','tenant_admin',NULL,false) RETURNING id",Long.class);
        long legacyPerson=insertPerson(tenant,"admin-"+legacyAdmin,"Legacy Admin");
        jdbc.update("INSERT INTO tenant_person_roles(tenant_id,person_id,role) VALUES (?,?,'tenant_admin')",tenant,legacyPerson);
        platformTenants.ensureTenantAdminPerson(tenant,legacyAdmin,"legacy-owner");
        assertEquals(legacyPerson,jdbc.queryForObject("SELECT person_id FROM tenant_admin_persons WHERE admin_id=?",Long.class,legacyAdmin));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM tenant_persons WHERE tenant_id=? AND personnel_number=?",Integer.class,tenant,"admin-"+legacyAdmin));
    }

    @Test
    void departmentClaimRateLimitCoversCrossTargetProbingAndConcurrency() throws Exception {
        long user=createUser("13800139199");
        for(int index=0;index<20;index++) {
            int i=index;
            assertThrows(org.springframework.web.server.ResponseStatusException.class,
                    () -> departmentClaims.claim(user,"UNKNOWN"+i,1,"P"+i,"password"));
        }
        var limited=assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> departmentClaims.claim(user,"UNKNOWN-X",1,"P","password"));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS,limited.getStatusCode());
        assertEquals("尝试次数过多，请稍后重试",limited.getReason());
        assertEquals(20,jdbc.queryForObject("SELECT COUNT(*) FROM claim_rate_limits WHERE user_id=?",Integer.class,user));

        long concurrentUser=createUser("13800139200");
        int workers=25;
        CountDownLatch ready=new CountDownLatch(workers),start=new CountDownLatch(1);
        java.util.List<Integer> statuses=java.util.Collections.synchronizedList(new java.util.ArrayList<>());
        try(var executor=Executors.newFixedThreadPool(workers)) {
            for(int index=0;index<workers;index++) {
                int i=index;
                executor.submit(() -> {
                    ready.countDown();
                    try { start.await(); } catch (InterruptedException exception) { Thread.currentThread().interrupt(); return; }
                    try { departmentClaims.claim(concurrentUser,"RACE"+i,1,"R"+i,"password"); statuses.add(200); }
                    catch(org.springframework.web.server.ResponseStatusException exception) { statuses.add(exception.getStatusCode().value()); }
                });
            }
            assertTrue(ready.await(10,TimeUnit.SECONDS));
            start.countDown();
            long deadline=System.currentTimeMillis()+20000;
            while(statuses.size()<workers && System.currentTimeMillis()<deadline) Thread.sleep(50);
        }
        assertEquals(workers,statuses.size());
        assertTrue(statuses.contains(HttpStatus.TOO_MANY_REQUESTS.value()),"并发探测必须触发整体限流");
        assertEquals(20,jdbc.queryForObject("SELECT COUNT(*) FROM claim_rate_limits WHERE user_id=?",Integer.class,concurrentUser));
    }

    @Test
    void smsOutboxSendsOnlyAfterCommitAndStoresNoPlaintextCode() throws Exception {
        String subject="outbox-"+System.nanoTime();
        String subjectKey=verificationChallenges.digest("outbox-test:"+subject);
        var template=new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.executeWithoutResult(status -> {
            smsOutbox.schedule(null,"outbox-test",subject,"13800000999","987654");
            status.setRollbackOnly();
        });
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM sms_outbox WHERE subject_key=?",Integer.class,subjectKey));
        template.executeWithoutResult(status -> smsOutbox.schedule(null,"outbox-test",subject,"13800000999","987654"));
        var row=jdbc.queryForMap("SELECT status,payload FROM sms_outbox WHERE subject_key=?",subjectKey);
        assertEquals("sent",row.get("status"));
        assertNull(row.get("payload"),"发送成功后必须清除验证码密文");
        assertFalse(jdbc.queryForObject("SELECT COALESCE(payload,'') FROM sms_outbox WHERE subject_key=?",String.class,subjectKey).contains("987654"));

        int workers=5;
        CountDownLatch ready=new CountDownLatch(workers),start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(workers)) {
            for(int index=0;index<workers;index++) {
                int i=index;
                executor.submit(() -> {
                    ready.countDown();
                    try { start.await(); } catch (InterruptedException exception) { Thread.currentThread().interrupt(); return; }
                    template.executeWithoutResult(status -> smsOutbox.schedule(null,"outbox-test",subject+"-"+i,"13800000999","111111"));
                });
            }
            assertTrue(ready.await(10,TimeUnit.SECONDS));
            start.countDown();
        }
        Thread.sleep(500);
        assertEquals(workers+1,jdbc.queryForObject("SELECT COUNT(*) FROM sms_outbox WHERE kind='outbox-test' AND status='sent'",Integer.class));
    }

    private long insertTenant(String slug) { return insertTenant(slug,slug); }

    @Test
    void disablingUsersThroughEitherAdminApiRevokesExistingTokens() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        long platformDisabled=createUser("13800139106"),legacyDisabled=createUser("13800139107");
        String platformToken=versionedToken(platformDisabled,userTokenVersions.currentVersion(platformDisabled));
        String legacyToken=versionedToken(legacyDisabled,userTokenVersions.currentVersion(legacyDisabled));
        assertEquals(200,get("/todos",platformToken).getStatusCode().value());
        assertEquals(200,get("/todos",legacyToken).getStatusCode().value());

        assertEquals(200,send(HttpMethod.PATCH,"/platform/accounts/"+platformDisabled+"/status",
                Map.of("disabled",true,"reason","违规使用"),platform).getStatusCode().value());
        assertEquals(403,get("/todos",platformToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/accounts/"+platformDisabled+"/status",
                Map.of("disabled",false,"reason","恢复账号"),platform).getStatusCode().value());
        assertEquals(401,get("/todos",platformToken).getStatusCode().value(),
                "重新启用不得恢复停用前的令牌");

        assertEquals(200,send(HttpMethod.PATCH,"/admin/users/"+legacyDisabled+"/status",
                Map.of("disabled",true,"reason","违规使用"),platform).getStatusCode().value());
        assertEquals(403,get("/todos",legacyToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/admin/users/"+legacyDisabled+"/status",
                Map.of("disabled",false,"reason","恢复账号"),platform).getStatusCode().value());
        assertEquals(401,get("/todos",legacyToken).getStatusCode().value());
    }

    @Test
    void organizationFeedbackAnonymizesDeletedAuthorsButKeepsRecordsVisible() throws Exception {
        long tenant=insertTenant("feedback-anon","Feedback Anon");
        long root=insertOrganization(tenant,null,"Root");
        long managerUser=createUser("13800139111");
        long managerPerson=insertPerson(tenant,"M-1","Dept Manager");
        jdbc.update("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,role,status) VALUES (?,?,?,?,'primary','active')",
                tenant,root,managerPerson,managerUser);
        long activeUser=createUser("13800139112"),deletedUser=createUser("13800139113");
        long activePerson=insertPerson(tenant,"E-1","Active Member");
        long deletedPerson=insertPerson(tenant,"E-2","Deleted Member");
        long activeAccount=jdbc.queryForObject("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,role,status) VALUES (?,?,?,?,'member','active') RETURNING id",
                Long.class,tenant,root,activePerson,activeUser);
        long deletedAccount=jdbc.queryForObject("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,role,status) VALUES (?,?,?,?,'member','active') RETURNING id",
                Long.class,tenant,root,deletedPerson,deletedUser);
        long activeFeedback=jdbc.queryForObject("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message) VALUES (?,?,?,?,'需要帮助') RETURNING id",
                Long.class,tenant,root,activeAccount,activeUser);
        long deletedFeedback=jdbc.queryForObject("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message) VALUES (?,?,?,?,'历史反馈') RETURNING id",
                Long.class,tenant,root,deletedAccount,deletedUser);
        // 模拟用户注销：author_user_id 置空，account_id 仍保留组织审计关联。
        jdbc.update("UPDATE organization_feedback SET author_user_id=NULL WHERE id=?",deletedFeedback);

        var rows=organizationFeedback.list(managerUser,tenant);
        var activeRow=rows.stream().filter(row -> row.id()==activeFeedback).findFirst().orElseThrow();
        var deletedRow=rows.stream().filter(row -> row.id()==deletedFeedback).findFirst().orElseThrow();
        assertEquals("E-1",activeRow.personnelNumber(),"未注销用户仍返回工号");
        assertEquals("已注销成员",deletedRow.personnelNumber(),"注销后不得通过 account_id 重新识别");
        assertEquals("历史反馈",deletedRow.message(),"保留反馈正文与处理记录");
        assertEquals(2,rows.size(),"组织管理员可见范围不变");
        organizationFeedback.resolve(managerUser,tenant,deletedFeedback,"已处理");
        assertEquals("resolved",organizationFeedback.list(managerUser,tenant).stream()
                .filter(row -> row.id()==deletedFeedback).findFirst().orElseThrow().status());
    }

    @Test
    void disablingAdminsOrTenantsRevokesTheirExistingTokens() throws Exception {
        long platformId=createAdmin("super_admin",null);
        String platform=token(platformId,"admin",Instant.now().plusSeconds(3600),true);
        long adminId=createAdmin("tenant_admin",null);
        String adminToken=token(adminId,"admin",Instant.now().plusSeconds(3600),true);
        assertEquals(200,get("/admin/me",adminToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/admins/"+adminId+"/status",
                Map.of("disabled",true,"reason","测试停用"),platform).getStatusCode().value());
        ResponseEntity<String> disabledAdmin= get("/admin/me",adminToken);
        assertEquals(403,disabledAdmin.getStatusCode().value(),disabledAdmin.getBody());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/admins/"+adminId+"/status",
                Map.of("disabled",false,"reason","恢复账号"),platform).getStatusCode().value());
        assertEquals(401,get("/admin/me",adminToken).getStatusCode().value(),
                "重新启用管理员不得恢复停用前的令牌");

        long tenant=insertTenant("tenant-token-revoke","Tenant Token Revoke");
        long tenantAdminId=createAdmin("tenant_admin",tenant);
        String tenantAdminToken=token(tenantAdminId,"admin",Instant.now().plusSeconds(3600),true);
        assertEquals(200,get("/admin/me",tenantAdminToken).getStatusCode().value());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/tenants/"+tenant+"/status",
                Map.of("disabled",true,"reason","暂停服务"),platform).getStatusCode().value());
        ResponseEntity<String> disabledTenantAdmin= get("/admin/me",tenantAdminToken);
        // 停用租户会同时撤销该租户管理员的令牌版本，因此过滤器以「令牌失效」(401) 拒绝，
        // 而不是等到租户状态检查再返回 403。
        assertEquals(401,disabledTenantAdmin.getStatusCode().value(),disabledTenantAdmin.getBody());
        assertEquals(200,send(HttpMethod.PATCH,"/platform/tenants/"+tenant+"/status",
                Map.of("disabled",false,"reason","恢复服务"),platform).getStatusCode().value());
        assertEquals(401,get("/admin/me",tenantAdminToken).getStatusCode().value(),
                "重新启用租户不得恢复停用前的管理员令牌");
    }

    @Autowired com.chronocloud.chronoflow.department.service.RetentionService retentionService;

    @Test
    void retentionDeletesOnlyRowsOlderThanTheConfiguredWindowInBatches() throws Exception {
        long tenant=insertTenant("retention","Retention");
        long root=insertOrganization(tenant,null,"Root");
        long user=createUser("13800139201");
        long person=insertPerson(tenant,"R-1","Retention User");
        long account=jdbc.queryForObject("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,role,status) "
                + "VALUES (?,?,?,?,'primary','active') RETURNING id",Long.class,tenant,root,person,user);
        OffsetDateTime reference=OffsetDateTime.now(ZoneOffset.UTC);
        OffsetDateTime cutoff=reference.minusMonths(24);
        for(int i=0;i<5;i++) {
            jdbc.update("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message,created_at) VALUES (?,?,?,?,?,?)",
                    tenant,root,account,user,"过期反馈 "+i,cutoff.minusSeconds(60+i));
            jdbc.update("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,result,created_at) VALUES (?,?,?,?, 'success', ?)",
                    user,tenant,root,"retention.expired",cutoff.minusSeconds(60+i));
        }
        long boundaryFeedback=jdbc.queryForObject("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message,created_at) VALUES (?,?,?,?, '边界反馈', ?) RETURNING id",
                Long.class,tenant,root,account,user,cutoff);
        long boundaryAudit=jdbc.queryForObject("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,result,created_at) VALUES (?,?,?,?, 'success', ?) RETURNING id",
                Long.class,user,tenant,root,"retention.boundary",cutoff);
        long recentFeedback=jdbc.queryForObject("INSERT INTO organization_feedback(tenant_id,department_id,account_id,author_user_id,message,created_at) VALUES (?,?,?,?, '近期反馈', ?) RETURNING id",
                Long.class,tenant,root,account,user,reference);
        jdbc.update("INSERT INTO department_audits(actor_user_id,tenant_id,department_id,action,result,created_at) VALUES (?,?,?,?, 'success', ?)",
                user,tenant,root,"retention.recent",reference);
        OffsetDateTime platformCutoff=reference.minusMonths(12);
        for(int i=0;i<5;i++) {
            jdbc.update("INSERT INTO audit_logs(actor_kind,action,target_type,result,created_at) VALUES ('platform_admin','retention.platform.expired','test','success',?)",
                    platformCutoff.minusSeconds(60+i));
        }
        jdbc.update("INSERT INTO audit_logs(actor_kind,action,target_type,result,created_at) VALUES ('platform_admin','retention.platform.boundary','test','success',?)",platformCutoff);
        jdbc.update("INSERT INTO audit_logs(actor_kind,action,target_type,result,created_at) VALUES ('platform_admin','retention.platform.recent','test','success',?)",reference);

        var deleted=retentionService.purgeOnce(reference);

        assertEquals(5,deleted.get("feedback"),"5 条过期反馈应分批删除");
        assertEquals(5,deleted.get("department_audits"),"5 条过期审计应分批删除");
        assertEquals(5,deleted.get("platform_audits"),"5 条过期平台审计应分批删除");
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM organization_feedback WHERE tenant_id=?",Integer.class,tenant));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM department_audits WHERE tenant_id=?",Integer.class,tenant));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM organization_feedback WHERE id=?",Integer.class,boundaryFeedback),
                "创建时间恰好等于保留期边界不得删除");
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM department_audits WHERE id=?",Integer.class,boundaryAudit));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM organization_feedback WHERE id=?",Integer.class,recentFeedback));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'retention.platform.%'",Integer.class),
                "平台审计保留期边界和近期记录不得删除");
    }

    private ResponseEntity<String> postOnce(String path, Object body) throws Exception {
        var request = java.net.http.HttpRequest.newBuilder(URI.create(uri(path)))
                .header("Content-Type", "application/json")
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();
        var response = java.net.http.HttpClient.newHttpClient().send(request,
                java.net.http.HttpResponse.BodyHandlers.ofString());
        return ResponseEntity.status(response.statusCode()).body(response.body());
    }

    private void issueCode(String phone, String code, Instant expiresAt) throws Exception {
        String subjectKey = hmac("sms:" + phone);
        String codeHash = hmac(subjectKey + ":" + code);
        jdbc.update("INSERT INTO verification_challenges(subject_key, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)",
                subjectKey, codeHash, expiresAt.atOffset(ZoneOffset.UTC));
    }

    private String hmac(String value) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(configuredSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
    }

    private void claim(long user,String organization,long internalDepartment,String number,String password) {
        Long publicId=jdbc.queryForObject("SELECT COALESCE(public_department_id,id) FROM organizations WHERE id=?",Long.class,internalDepartment);
        departmentClaims.claim(user,organization,publicId,number,password);
    }

    /** Historical department-root fixtures used to verify compatibility with existing tenants. */
    private Map<String,Object> createLegacyOrganization(com.chronocloud.chronoflow.auth.security.AdminPrincipal actor,String name,String rootName,String number,String password) {
        var created=departmentManagement.createEmptyTenant(actor,name);
        long tenant=((Number)created.get("tenant_id")).longValue();
        long root=jdbc.queryForObject("INSERT INTO organizations(tenant_id,name,public_department_id) VALUES (?,?,1) RETURNING id",Long.class,tenant,rootName);
        long person=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES (?,?,?) RETURNING id",Long.class,tenant,number,number);
        long account=jdbc.queryForObject("INSERT INTO department_accounts(tenant_id,department_id,person_id,role,password_hash,password_expires_at) VALUES (?,?,?,'primary',?,now()+interval '7 days') RETURNING id",Long.class,tenant,root,person,new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password));
        jdbc.update("INSERT INTO department_audits(actor_admin_id,tenant_id,department_id,action,target_id,result) VALUES (?,?,?,'organization.create',?,'success')",actor.id(),tenant,root,account);
        return Map.of("tenant_id",tenant,"organization_id",created.get("organization_id"),"department_key",root,"department_id",1L,"account_id",account);
    }

    private long createUser(String phone) {
        return jdbc.queryForObject("INSERT INTO users(phone, disabled, created_at) VALUES (?, false, now()) RETURNING id",
                Long.class, phone);
    }

    private long createAdmin(String role,Long tenantId) {
        long id=jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES (?,?,?, ?,false) RETURNING id",
                Long.class,"test-"+System.nanoTime(),"unused",role,tenantId);
        if("tenant_admin".equals(role)&&tenantId!=null) seedTenantAdminPerson(id,tenantId);
        return id;
    }

    private long createAdmin(String role,Long tenantId,boolean seedTenantAdminPerson) {
        long id=jdbc.queryForObject("INSERT INTO admin_accounts(username,password_hash,role,tenant_id,disabled) VALUES (?,?,?, ?,false) RETURNING id",
                Long.class,"test-"+System.nanoTime(),"unused",role,tenantId);
        if(seedTenantAdminPerson&&"tenant_admin".equals(role)&&tenantId!=null)seedTenantAdminPerson(id,tenantId);
        return id;
    }

    private void seedTenantAdminPerson(long adminId,long tenantId) {
        long personId=jdbc.queryForObject("INSERT INTO tenant_persons(tenant_id,personnel_number,name,disabled) VALUES (?,?,?,false) RETURNING id",
                Long.class,tenantId,"admin-"+adminId,"Tenant Admin");
        jdbc.update("INSERT INTO tenant_person_roles(tenant_id,person_id,role) VALUES (?,?,'tenant_admin')",tenantId,personId);
    }

    private String token(long userId, String type, Instant expiresAt, boolean includeSubject) {
        Instant issuedAt = Instant.now();
        if (expiresAt != null && !expiresAt.isAfter(issuedAt)) issuedAt = expiresAt.minusSeconds(60);
        var claims = JwtClaimsSet.builder().id("test-" + userId + "-" + System.nanoTime())
                .issuedAt(issuedAt);
        if (includeSubject) claims.subject(Long.toString(userId));
        if (expiresAt != null) claims.expiresAt(expiresAt);
        if (type != null) claims.claim("type", type);
        return jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims.build())).getTokenValue();
    }
}
