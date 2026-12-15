package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantPersonRepository;

import com.chronocloud.chronoflow.tenant.model.PersonRequests.*;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@org.springframework.stereotype.Service
public class TenantPersonService {
    private static final int NAME_MAX = 80;
    private static final int NUMBER_MAX = 40;
    private static final int ORGANIZATION_MAX = 2000;
    private final TenantPersonRepository repository;
    private final TenantAccessService access;

    public TenantPersonService(TenantPersonRepository repository, TenantAccessService access) {
        this.repository = repository;
        this.access = access;
    }

    public Map<String,Object> list(String q, Long organization_id, String binding, int page, int size,
            AdminPrincipal admin) {
        long tenant=access.requireTenant(admin); Set<Long> scope=access.managedOrganizations(tenant,admin);
        if(page<1||size<1) throw bad("分页参数无效");
        if(!List.of("all","bound","unbound","pending").contains(binding)) throw bad("绑定状态无效");
        if(organization_id!=null) { access.requireOrganization(tenant,organization_id); if(scope!=null&&!scope.contains(organization_id)) throw notFound("组织不存在或不在管理范围内"); }
        int limit=Math.min(size,200);
        Long own=adminPerson(tenant,admin);
        int total=repository.countPersons(tenant,q,organization_id,binding,scope,own);
        List<Long> ids=repository.listPage(tenant,q,organization_id,binding,scope,own,limit,(page-1L)*limit);
        Map<Long,Map<String,Object>> details=repository.persons(tenant,ids,scope);
        List<Map<String,Object>> items=ids.stream().map(details::get).filter(java.util.Objects::nonNull).toList();
        return Map.of("total",total,"items",items);
    }

    public Map<String,Object> detail(long personId,AdminPrincipal admin){
        long tenant=access.requireTenant(admin); requirePerson(tenant,personId,admin,false);
        Map<String,Object> out=repository.person(personId,tenant,access.managedOrganizations(tenant,admin));
        Long own=adminPerson(tenant,admin); out.put("is_self",own!=null&&own==personId); return out;
    }

    @Transactional
    public Map<String,Object> create(PersonRequest body,AdminPrincipal admin){
        long tenant=access.lockTenant(admin); String number=body.personnel_number().strip(), name=body.name().strip();
        if(repository.numberCount(tenant,number)>0) throw conflict("该学号/工号已存在，请编辑已有记录而不是重复添加");
        long id;try{id=repository.insert(tenant,number,name);}catch(org.springframework.dao.DataIntegrityViolationException e){throw conflict("该学号/工号已存在");}
        List<Long> added=assign(tenant,id,body.organization_ids()==null?List.of():body.organization_ids(),admin);
        access.audit(admin,"person.create","person",id,tenant,null,Map.of("personnel_number",number,"organizations",added)); return repository.person(id,tenant,access.managedOrganizations(tenant,admin));
    }

    @Transactional
    public Map<String,Object> update(long personId,PersonPatchRequest body,AdminPrincipal admin){
        long tenant=access.lockTenant(admin); requirePerson(tenant,personId,admin,true);
        var rows=repository.lockPerson(tenant,personId);
        Object[] p=rows.getFirst(); String number=(String)p[0],name=(String)p[1]; boolean disabled=(Boolean)p[2];
        if(body.personnel_number()!=null){String n=body.personnel_number().strip(); if(n.isEmpty())throw bad("学号/工号不能为空"); if(number.startsWith("admin-")&&!number.equals(n))throw conflict("租户管理员的人员记录不能修改编号"); if(!number.equals(n)&&repository.otherNumberCount(tenant,n,personId)>0)throw conflict("该学号/工号已存在"); number=n;}
        if(body.name()!=null) { name=body.name().strip(); if(name.isEmpty())throw bad("姓名不能为空"); }
        if(body.disabled()!=null){Long own=adminPerson(tenant,admin); if(own!=null&&own==personId)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"不能停用当前登录账号对应的人员记录"); disabled=body.disabled();}
        repository.update(personId,number,name,disabled);
        access.audit(admin,"person.update","person",personId,tenant,null,Map.of("personnel_number",number,"disabled",disabled)); return repository.person(personId,tenant,access.managedOrganizations(tenant,admin));
    }

    public Map<String,String> export(AdminPrincipal admin){
        long tenant=access.requireTenant(admin); Set<Long> scope=access.managedOrganizations(tenant,admin);
        Long own=adminPerson(tenant,admin);
        List<Long> ids=repository.exportIds(tenant,scope,own);
        Map<Long,Map<String,Object>> details=repository.persons(tenant,ids,scope);
        StringBuilder csv=new StringBuilder("姓名,学号,所属组织,账号状态,负责组织\r\n");
        for(Long id:ids){Map<String,Object> p=details.get(id); if(p==null) continue; @SuppressWarnings("unchecked") List<Map<String,Object>> memberships=(List<Map<String,Object>>)p.get("memberships");
            List<String> orgs=memberships.stream().map(m->(String)m.get("organization_name")).toList(); List<String> managers=memberships.stream().filter(m->"manager".equals(m.get("role"))).map(m->(String)m.get("organization_name")).toList();
            appendCsv(csv,(String)p.get("name"));appendCsv(csv,(String)p.get("personnel_number"));appendCsv(csv,String.join("、",orgs));appendCsv(csv,Boolean.TRUE.equals(p.get("bound"))?"已绑定":"待绑定");appendCsv(csv,String.join("、",managers));csv.append("\r\n");}
        return Map.of("csv_text",csv.toString());
    }

    public Map<String,Object> previewImport(ImportRequest body,AdminPrincipal admin){long tenant=access.requireTenant(admin);access.requireTenantAdmin(tenant,admin);return analyzeImport(tenant,body.csv_text());}

    @Transactional
    public Map<String,Object> commitImport(ImportRequest body,AdminPrincipal admin){long tenant=access.lockTenant(admin);access.requireTenantAdmin(tenant,admin);Map<String,Object>result=analyzeImport(tenant,body.csv_text());@SuppressWarnings("unchecked") List<Map<String,Object>> rows=(List<Map<String,Object>>)result.get("rows");int created=0;for(Map<String,Object>row:rows){if(!"ok".equals(row.get("status")))continue;long id=repository.insert(tenant,row.get("personnel_number"),row.get("name"));@SuppressWarnings("unchecked") List<Long> orgIds=(List<Long>)row.get("organization_ids");for(Long org:orgIds)repository.addMembership(tenant,org,id);created++;} @SuppressWarnings("unchecked") Map<String,Integer> summary=(Map<String,Integer>)result.get("summary");summary.put("created",created);access.audit(admin,"person.import","tenant",tenant,tenant,null,Map.of("created",created,"summary",summary));return result;}

    private Map<String,Object> analyzeImport(long tenant,String text){
        List<List<String>>lines=parseCsv(text);
        if(lines.isEmpty())throw bad("文件为空，请至少包含“姓名、学号”表头");
        Map<String,Integer>columns=new LinkedHashMap<>();
        String[][]aliases={{"name","姓名","名字","name"},{"number","学号","工号","编号","学号/工号","学号或工号","personnel_number","number","no"},{"org","组织","所属组织","organization","org","班级"}};
        for(String[]group:aliases)for(int i=0;i<lines.getFirst().size();i++){String value=normalizeHeader(lines.getFirst().get(i));for(int j=1;j<group.length;j++)if(value.equals(normalizeHeader(group[j]))){columns.putIfAbsent(group[0],i);break;}}
        if(!columns.containsKey("name")||!columns.containsKey("number"))throw bad("表头需包含“姓名”和“学号”两列（组织列可选，表头如：姓名,学号,组织）");
        List<Map<String,Object>>rows=new ArrayList<>();
        Set<String>existing=new HashSet<>(repository.numbers(tenant));
        TenantPersonRepository.OrganizationIndex orgs=repository.organizations(tenant);
        Map<String,Integer>seen=new LinkedHashMap<>();
        for(int i=1;i<lines.size();i++){
            List<String>cells=lines.get(i); if(cells.stream().allMatch(String::isBlank))continue;
            String name=cell(cells,columns.get("name")),number=cell(cells,columns.get("number")),organization=cell(cells,columns.get("org"));
            Map<String,Object>row=new LinkedHashMap<>();
            row.put("line",i+1);row.put("name",name);row.put("personnel_number",number);row.put("organization",organization);
            row.put("status","ok");row.put("message","");
            List<Long>ids=new ArrayList<>();List<String>names=new ArrayList<>();
            row.put("organization_ids",ids);row.put("organization_names",names);
            if(name.isBlank()){row.put("status","error");row.put("message","姓名不能为空");}
            else if(name.length()>NAME_MAX){row.put("status","error");row.put("message","姓名超过 "+NAME_MAX+" 个字符，请缩短后再导入");}
            else if(number.isBlank()){row.put("status","error");row.put("message","学号/工号不能为空");}
            else if(number.length()>NUMBER_MAX){row.put("status","error");row.put("message","学号/工号超过 "+NUMBER_MAX+" 个字符，请缩短后再导入");}
            else if(organization.length()>ORGANIZATION_MAX){row.put("status","error");row.put("message","组织列超过 "+ORGANIZATION_MAX+" 个字符，请缩短后再导入");}
            else if(seen.containsKey(number)){row.put("status","duplicate");row.put("message","与第 "+seen.get(number)+" 行学号重复");}
            else if(existing.contains(number)){row.put("status","duplicate");row.put("message","该学号/工号已在名单中，请编辑已有记录");}
            else{
                String[]tokens=organization.replace('，',',').replace('；',',').replace(';',',').replace('、',',').split(",");
                for(String raw:tokens){
                    String token=raw.strip(); if(token.isEmpty())continue;
                    Map<String,Object>match=resolveOrganization(orgs,token,row);
                    if(match==null)break;
                    ids.add((Long)match.get("id"));names.add(token);
                }
            }
            seen.putIfAbsent(number,i+1);
            rows.add(row);
        }
        if(rows.isEmpty())throw bad("文件中没有数据行");
        Map<String,Integer>summary=new LinkedHashMap<>();
        for(String s:List.of("ok","duplicate","org_missing","ambiguous","error"))summary.put(s,(int)rows.stream().filter(x->s.equals(x.get("status"))).count());
        summary.put("total",rows.size());
        return Map.of("rows",rows,"summary",summary);
    }

    /**
     * 组织消歧：先按名称精确匹配；同名时只接受完整路径（如“学院/计算机系”），
     * 仍无法唯一确定的行返回 ambiguous，不再静默选择第一项。
     */
    private Map<String,Object> resolveOrganization(TenantPersonRepository.OrganizationIndex orgs,String token,Map<String,Object> row) {
        List<Map<String,Object>> matches=orgs.byName().get(token);
        if(matches==null||matches.isEmpty()) matches=orgs.byPath().get(normalizePath(token));
        if(matches==null||matches.isEmpty()) {row.put("status","org_missing");row.put("message","找不到组织“"+token+"”，请先创建后再导入");return null;}
        if(matches.size()>1) {
            row.put("status","ambiguous");
            row.put("message","组织“"+token+"”对应多个组织（"+String.join("、",matches.stream().limit(3).map(m->String.valueOf(m.get("path"))).toList())+"），请改用完整路径");
            return null;
        }
        Map<String,Object> match=matches.getFirst();
        if(Boolean.TRUE.equals(match.get("disabled"))) {row.put("status","org_missing");row.put("message","组织“"+token+"”已停用");return null;}
        return match;
    }

    private String normalizePath(String value) {
        StringBuilder out=new StringBuilder();
        for(String part:value.replace('＞','/').replace('>','/').split("/")) {
            String segment=part.strip(); if(segment.isEmpty())continue;
            if(!out.isEmpty())out.append('/');
            out.append(segment);
        }
        return out.toString();
    }

    private List<List<String>>parseCsv(String text){String s=text.startsWith("\ufeff")?text.substring(1):text;List<List<String>>rows=new ArrayList<>();List<String>row=new ArrayList<>();StringBuilder cell=new StringBuilder();boolean quoted=false;for(int i=0;i<s.length();i++){char c=s.charAt(i);if(quoted){if(c=='"'&&i+1<s.length()&&s.charAt(i+1)=='"'){cell.append('"');i++;}else if(c=='"')quoted=false;else cell.append(c);}else if(c=='"'&&cell.length()==0)quoted=true;else if(c==','){row.add(cell.toString());cell.setLength(0);}else if(c=='\n'||c=='\r'){if(c=='\r'&&i+1<s.length()&&s.charAt(i+1)=='\n')i++;row.add(cell.toString());cell.setLength(0);rows.add(row);row=new ArrayList<>();}else cell.append(c);}if(quoted)throw bad("CSV 包含未闭合的引号，请检查文件内容");row.add(cell.toString());if(!row.isEmpty()||!rows.isEmpty())rows.add(row);return rows;}
    private String normalizeHeader(String s){return (s==null?"":s).strip().toLowerCase(java.util.Locale.ROOT).replace(" ","").replace("：",":").replaceFirst("^\\ufeff","");}

    private List<Long> assign(long tenant,long person,List<Long> orgs,AdminPrincipal admin){List<Long> added=new ArrayList<>(); Set<Long> scope=access.managedOrganizations(tenant,admin);
        for(Long org:orgs.stream().distinct().toList()){access.requireOrganization(tenant,org); if(scope!=null&&!scope.contains(org))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"只能把人员分配到你有管理权限的组织"); Boolean disabled=repository.organizationDisabled(org); if(Boolean.TRUE.equals(disabled))throw conflict("目标组织已停用");
            Integer exists=repository.membershipCount(org,person); if(exists==0){repository.addMembership(tenant,org,person); added.add(org);}}
        return added;
    }

    /**
     * 统一的授权规则：读取可见 = 至少一个组织在范围内；写入可修改 = 全部组织都在范围内。
     * 列表、详情、导出与申请队列共用同一规则，避免出现能看到的记录无法打开或无法审核。
     */
    private void requirePerson(long tenant,long id,AdminPrincipal admin,boolean write){
        Set<Long> scope=access.managedOrganizations(tenant,admin);
        Long own=adminPerson(tenant,admin);
        boolean allowed=write?repository.personWritable(tenant,id,scope,own):repository.personVisible(tenant,id,scope,own);
        if(!allowed) {
            if(repository.membershipCount(id)==0) throw notFound("人员不存在");
            throw write?new ResponseStatusException(HttpStatus.FORBIDDEN,"该人员不在你的管理范围内"):notFound("人员不存在或不在管理范围内");
        }
    }
    private Long adminPerson(long tenant,AdminPrincipal admin){return repository.adminPerson(tenant,admin.id());}
    private String cell(List<String>row,Integer index){return index==null||index>=row.size()?"":row.get(index).strip();}
    private void appendCsv(StringBuilder out,String value){String s=value==null?"":value;String trimmed=s.stripLeading();if(!trimmed.isEmpty()&&"=+-@".indexOf(trimmed.charAt(0))>=0)s="'"+s;out.append('"').append(s.replace("\"","\"\"")).append('"').append(',');}
    private ResponseStatusException bad(String s){return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,s);} private ResponseStatusException conflict(String s){return new ResponseStatusException(HttpStatus.CONFLICT,s);} private ResponseStatusException notFound(String s){return new ResponseStatusException(HttpStatus.NOT_FOUND,s);}
}
