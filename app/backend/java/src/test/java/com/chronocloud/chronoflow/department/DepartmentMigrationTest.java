package com.chronocloud.chronoflow.department;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class DepartmentMigrationTest {
    @Container static final PostgreSQLContainer<?> DB=new PostgreSQLContainer<>("postgres:17-alpine").withDatabaseName("migration_test");
    @Test void upgradePreservesExistingTenantAndDoesNotClaimOldMemberships() throws Exception {
        String schema=resource("schema.sql");
        String marker="-- Department identity schema (also supplied as an incremental migration).";
        assertTrue(schema.contains(marker));
        String migration=resource("migrations/20261209_department_accounts.sql");
        try (var connection=DriverManager.getConnection(DB.getJdbcUrl(),DB.getUsername(),DB.getPassword());var sql=connection.createStatement()) {
            sql.execute("DROP SCHEMA public CASCADE");
            sql.execute("CREATE SCHEMA public");
            sql.execute(schema.substring(0,schema.indexOf(marker)));
            sql.execute("SET search_path TO public");
            sql.execute("INSERT INTO users(id,phone,disabled,created_at) VALUES(1001,'13800000100',false,now())");
            sql.execute("INSERT INTO tenants(id,name,slug,code) VALUES(1001,'旧租户','old-tenant','OLDTENANT')");
            sql.execute("INSERT INTO organizations(id,tenant_id,name) VALUES(1001,1001,'原组织')");
            sql.execute("INSERT INTO tenant_persons(id,tenant_id,personnel_number,name,user_id) VALUES(1001,1001,'OLD1','原成员',1001)");
            sql.execute("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES(1001,1001,1001,'manager')");
            connection.setAutoCommit(false);sql.execute(migration);connection.commit();
            try(var rows=sql.executeQuery("SELECT t.department_model,p.user_id,m.role,(SELECT count(*) FROM department_accounts),(SELECT public_department_id FROM organizations WHERE id=1001) FROM tenants t JOIN tenant_persons p ON p.tenant_id=t.id JOIN organization_memberships m ON m.person_id=p.id WHERE t.id=1001")) {
                assertTrue(rows.next());assertFalse(rows.getBoolean(1));assertEquals(1001,rows.getInt(2));assertEquals("manager",rows.getString(3));assertEquals(0,rows.getInt(4));assertEquals(1001,rows.getLong(5));
            }
        }
    }
    @Test void adminPersonLinksBackfillOnlyAdministratorsOrOwners() throws Exception {
        String schema=resource("schema.sql");
        String marker="-- SMS outbox and tenant admin person links (also supplied as an incremental migration).";
        assertTrue(schema.contains(marker));
        String migration=resource("migrations/20261210_sms_outbox_and_admin_links.sql");
        try (var connection=DriverManager.getConnection(DB.getJdbcUrl(),DB.getUsername(),DB.getPassword());var sql=connection.createStatement()) {
            sql.execute("DROP SCHEMA public CASCADE");
            sql.execute("CREATE SCHEMA public");
            sql.execute(schema.substring(0,schema.indexOf(marker)));
            sql.execute("SET search_path TO public");
            sql.execute("INSERT INTO tenants(id,name,slug,code) VALUES (2001,'链接租户','link-tenant','LINKTENANT')");
            sql.execute("INSERT INTO admin_accounts(id,username,password_hash,role,disabled,tenant_id) VALUES"
                    + "(2001,'legacy-admin','hash','tenant_admin',false,2001),"
                    + "(2002,'collision-admin','hash','tenant_admin',false,2001),"
                    + "(2003,'owner-admin','hash','tenant_admin',false,2001)");
            sql.execute("INSERT INTO tenant_persons(id,tenant_id,personnel_number,name) VALUES (2001,2001,'admin-2001','Legacy Admin')");
            sql.execute("INSERT INTO tenant_person_roles(tenant_id,person_id,role) VALUES (2001,2001,'tenant_admin')");
            sql.execute("INSERT INTO tenant_persons(id,tenant_id,personnel_number,name) VALUES (2002,2001,'admin-2002','Normal Person')");
            sql.execute("INSERT INTO organizations(id,tenant_id,name) VALUES (2001,2001,'Org')");
            sql.execute("INSERT INTO tenant_persons(id,tenant_id,personnel_number,name) VALUES (2003,2001,'admin-2003','Owner')");
            sql.execute("INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES (2001,2001,2003,'manager')");
            connection.setAutoCommit(false);sql.execute(migration);connection.commit();
            try(var rows=sql.executeQuery("SELECT admin_id,person_id FROM tenant_admin_persons ORDER BY admin_id")) {
                assertTrue(rows.next());assertEquals(2001,rows.getLong(1));assertEquals(2001,rows.getLong(2));
                assertTrue(rows.next());assertEquals(2003,rows.getLong(1));assertEquals(2003,rows.getLong(2));
                assertFalse(rows.next(),"编号冲突的普通人员不得被回填为管理员");
            }
            sql.execute("INSERT INTO sms_outbox(kind,subject_key,phone,payload) VALUES ('test','key','13800000000','payload')");
            sql.execute("INSERT INTO claim_rate_limits(user_id,ip_key) VALUES (1,'ip')");
        }
    }

    @Test void tenantAdministratorMigrationPreservesExistingDepartmentAndTenantAccounts() throws Exception {
        String schema=resource("schema.sql");
        String marker="-- Tenant administrators are claimed by personal accounts independently of departments.";
        assertTrue(schema.contains(marker));
        String migration=resource("migrations/20261216_tenant_administrator_identities.sql");
        try (var connection=DriverManager.getConnection(DB.getJdbcUrl(),DB.getUsername(),DB.getPassword());var sql=connection.createStatement()) {
            sql.execute("DROP SCHEMA public CASCADE"); sql.execute("CREATE SCHEMA public");
            sql.execute(schema.substring(0,schema.indexOf(marker)));
            sql.execute("SET search_path TO public");
            sql.execute("INSERT INTO users(id,phone,disabled,created_at) VALUES(3001,'13800000300',false,now())");
            sql.execute("INSERT INTO tenants(id,name,slug,code,department_model) VALUES(3001,'existing','existing','EXISTING',true)");
            sql.execute("INSERT INTO organizations(id,tenant_id,name,public_department_id) VALUES(3001,3001,'root',1)");
            sql.execute("INSERT INTO tenant_persons(id,tenant_id,personnel_number,name) VALUES(3001,3001,'A1','member')");
            sql.execute("INSERT INTO department_accounts(tenant_id,department_id,person_id,user_id,role,status) VALUES(3001,3001,3001,3001,'primary','active')");
            sql.execute(migration);
            try(var rows=sql.executeQuery("SELECT (SELECT count(*) FROM tenant_administrator_identities),(SELECT count(*) FROM department_accounts WHERE user_id=3001 AND status='active'),(SELECT count(*) FROM organizations WHERE tenant_id=3001)")) {
                assertTrue(rows.next()); assertEquals(0,rows.getInt(1)); assertEquals(1,rows.getInt(2)); assertEquals(1,rows.getInt(3));
            }
        }
    }

    private static String resource(String path) throws Exception {
        try(var input=DepartmentMigrationTest.class.getClassLoader().getResourceAsStream(path)){assertNotNull(input,path);return new String(input.readAllBytes(),StandardCharsets.UTF_8);}
    }
}
