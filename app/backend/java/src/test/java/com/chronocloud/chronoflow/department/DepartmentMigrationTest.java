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
    private static String resource(String path) throws Exception {
        try(var input=DepartmentMigrationTest.class.getClassLoader().getResourceAsStream(path)){assertNotNull(input,path);return new String(input.readAllBytes(),StandardCharsets.UTF_8);}
    }
}
