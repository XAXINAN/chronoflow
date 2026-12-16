package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.AdminTokenVersions;
import com.chronocloud.chronoflow.department.mapper.OrganizationCancellationMapper;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
@Service
public class OrganizationCancellationService {
    private final OrganizationCancellationMapper mapper;
    private final AdminTokenVersions adminTokenVersions;
    public OrganizationCancellationService(OrganizationCancellationMapper mapper,AdminTokenVersions adminTokenVersions){this.mapper=mapper;this.adminTokenVersions=adminTokenVersions;}
    @Transactional
    public void cancel(AdminPrincipal admin,String code,String reason,boolean confirmed){
        if(admin==null || !"super_admin".equals(admin.role()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可注销组织");
        if(!confirmed || reason==null || reason.isBlank() || reason.length()>500)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请填写注销原因并确认");
        var organization=mapper.lock(code.strip().toUpperCase(Locale.ROOT));
        if(organization==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"组织不存在");
        if(organization.cancelled())throw new ResponseStatusException(HttpStatus.CONFLICT,"组织已注销");
        Long root=mapper.root(organization.id());
        // 需求 6、7.3：注销组织由平台管理员执行，撤销组织下全部部门身份并保留历史审计；
        // 组织内容随之失效，相关管理员收到站内通知，其他组织身份与个人账号不受影响。
        var managers=mapper.managerUsers(organization.id());
        mapper.hideContent(organization.id());mapper.removeAudiences(organization.id());
        mapper.revokeAccounts(organization.id());mapper.revokeTenantAdministrators(organization.id());mapper.cancel(organization.id());
        // 注销即停用租户：同一事务内撤销该组织全部管理员令牌，避免重新启用后旧会话复活。
        adminTokenVersions.invalidateAllForTenant(organization.id());
        if(root!=null) {
            managers.forEach(user -> mapper.notify(user,organization.id(),root,"组织“"+organization.name()+"”已由平台管理员注销，你的部门身份已失效。"));
            mapper.audit(admin.id(),organization.id(),root,reason.strip());
        } else mapper.auditWithoutRoot(admin.id(),organization.id(),reason.strip());
    }
}
