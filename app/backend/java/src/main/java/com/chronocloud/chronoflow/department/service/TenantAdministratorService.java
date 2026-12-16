package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.DepartmentClaimMapper;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper;
import com.chronocloud.chronoflow.platform.repository.PlatformTenantRepository;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TenantAdministratorService {
    private final TenantAdministratorMapper identities;
    private final DepartmentManagementMapper departments;
    private final DepartmentClaimMapper claims;
    private final PlatformTenantRepository platform;
    private final VerificationChallengeService challenges;
    private final TransactionTemplate transactions;
    private final BCryptPasswordEncoder passwords=new BCryptPasswordEncoder();
    public TenantAdministratorService(TenantAdministratorMapper identities,DepartmentManagementMapper departments,DepartmentClaimMapper claims,PlatformTenantRepository platform,VerificationChallengeService challenges,PlatformTransactionManager manager) {
        this.identities=identities;this.departments=departments;this.claims=claims;this.platform=platform;this.challenges=challenges;this.transactions=new TransactionTemplate(manager);
    }
    @Transactional
    public long create(AdminPrincipal actor,long tenant,String number,String password) {
        if(actor==null || !"super_admin".equals(actor.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可指定租户管理员");
        if(number==null || number.isBlank() || number.strip().length()>40 || password==null || password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length>72) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"工号或初始密码无效");
        if(departments.lockOrganization(tenant)==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"租户不存在或已停用");
        if(!platform.departmentModel(tenant)) throw new ResponseStatusException(HttpStatus.CONFLICT,"该租户使用原有账号模式");
        long person=departments.ensurePerson(tenant,number.strip());
        if(!Boolean.FALSE.equals(identities.personDisabled(tenant,person))) throw new ResponseStatusException(HttpStatus.CONFLICT,"该人员已停用或不存在");
        Long id=identities.create(tenant,person,passwords.encode(password));
        if(id==null) throw new ResponseStatusException(HttpStatus.CONFLICT,"该人员已有租户管理员身份");
        platform.recordAudit(actor.id(),"tenant_administrator.create","tenant_administrator",id,tenant,null,null);
        return id;
    }
    @Transactional
    public void revoke(AdminPrincipal actor,long tenant,long id,String reason) {
        if(actor==null || !"super_admin".equals(actor.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可撤销租户管理员");
        if(reason==null || reason.isBlank() || reason.length()>500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请填写撤销原因");
        if(departments.lockOrganization(tenant)==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"租户不存在或已停用");
        if(identities.revoke(tenant,id)==0) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"租户管理员身份不存在或已撤销");
        platform.recordAudit(actor.id(),"tenant_administrator.revoke","tenant_administrator",id,tenant,reason.strip(),null);
    }
    public List<TenantAdministratorMapper.Administrator> administrators(AdminPrincipal actor,long tenant) {
        if(actor==null || !"super_admin".equals(actor.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可查看租户管理员");
        platform.tenant(tenant);
        return identities.administrators(tenant);
    }
    public List<TenantAdministratorMapper.Identity> identities(long user){return identities.identities(user);}
    public void claim(long user,String code,String number,String password,String ip) {
        if(password.getBytes(StandardCharsets.UTF_8).length>72) throw failure(HttpStatus.UNAUTHORIZED);
        String subject=challenges.digest("claim-user:"+user), ipKey=challenges.digest("claim-ip:"+(ip==null?"unknown":ip));
        HttpStatus result=transactions.execute(status -> {
            List.of("ip:"+ipKey,"subject:"+subject).stream().sorted().forEach(this::lock);
            claims.deleteOldAttempts(user);
            if(claims.userAttempts(user)>=20 || claims.ipAttempts(ipKey)>=60) return HttpStatus.TOO_MANY_REQUESTS;
            claims.recordAttempt(user,ipKey);
            String normalized=code.strip().toUpperCase(Locale.ROOT);
            Long tenant=claims.lockTenant(normalized); if(tenant==null)return HttpStatus.UNAUTHORIZED;
            var person=claims.lockPerson(normalized,number.strip()); if(person==null)return HttpStatus.UNAUTHORIZED;
            var account=identities.lock(tenant,person.id());
            if(account==null || !"pending".equals(account.status()) || account.passwordHash()==null)return HttpStatus.UNAUTHORIZED;
            OffsetDateTime now=OffsetDateTime.now(ZoneOffset.UTC);
            if(account.lockedUntil()!=null && account.lockedUntil().isAfter(now))return HttpStatus.TOO_MANY_REQUESTS;
            if(account.passwordExpiresAt()==null || !account.passwordExpiresAt().isAfter(now))return HttpStatus.UNAUTHORIZED;
            if(!passwords.matches(password,account.passwordHash())) {
                int failures=account.lockedUntil()!=null && !account.lockedUntil().isAfter(now)?1:account.failedAttempts()+1;
                identities.failed(account.id(),failures>=5?0:failures,failures>=5?now.plusMinutes(15):null);
                identities.auditClaim(user,tenant,account.id(),"failure");
                return failures>=5?HttpStatus.TOO_MANY_REQUESTS:HttpStatus.UNAUTHORIZED;
            }
            if((person.userId()!=null && person.userId()!=user) || claims.conflictingBindings(person.id(),user)>0 || identities.conflictingBindings(person.id(),user)>0)return HttpStatus.CONFLICT;
            identities.claim(account.id(),user);identities.auditClaim(user,tenant,account.id(),"success");return HttpStatus.OK;
        });
        if(result!=HttpStatus.OK)throw failure(result);
    }
    private ResponseStatusException failure(HttpStatus status){return new ResponseStatusException(status,status==HttpStatus.TOO_MANY_REQUESTS?"尝试次数过多，请稍后重试":"申领失败，请检查凭证或联系管理员");}
    private void lock(String key) {try {claims.advisoryLock(ByteBuffer.wrap(java.security.MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8))).getLong());} catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
}
