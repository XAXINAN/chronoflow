package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.repository.PersonalTenantRepository;

import com.chronocloud.chronoflow.auth.model.PersonalTenantRequests.LookupRequest;
import com.chronocloud.chronoflow.auth.model.PersonalTenantRequests.JoinRequest;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class PersonalTenantService {
    private final JwtEncoder encoder; private final JwtDecoder decoder; private final PersonalTenantRepository repository;
    public PersonalTenantService(JwtEncoder encoder,JwtDecoder decoder,PersonalTenantRepository repository){this.encoder=encoder;this.decoder=decoder;this.repository=repository;}

    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Map<String,Object> lookup(LookupRequest body,Long userId){
        throttle(userId); String code=body.tenant_code().strip().toUpperCase(java.util.Locale.ROOT);String number=body.personnel_number().strip();
        var tenants=repository.lookupTenant(code);
        Long tenant=tenants.isEmpty()?null:(Long)tenants.getFirst()[0];Object[]t=tenants.isEmpty()?null:tenants.getFirst();
        var people=tenant==null?List.<Map<String,Object>>of():repository.lookupPerson(tenant,number);
        if(t==null||people.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"没有找到对应的名单记录，请确认租户 ID 与学号/工号");Map<String,Object>p=people.getFirst();long person=(Long)p.get("id");
        boolean pending=repository.hasPending(person);
        Integer ownBinding=repository.bindingCount(tenant,userId);
        String binding,message;
        if(Boolean.TRUE.equals(p.get("disabled"))){binding="disabled";message="该名单记录已停用，请联系老师或管理员";}
        else if(userId.equals(p.get("user_id"))){binding="already_bound";message="这个账号已经绑定了该名单记录";}
        else if(p.get("user_id")!=null){binding="bound_elsewhere";message="该名单已绑定其他账号，如有疑问请联系老师";}
        else if(pending){binding="pending";message="该名单已有待审核的申请，请等待审核结果";}
        else if(ownBinding!=null&&ownBinding>0){binding="already_bound";message="你的账号在本租户已绑定其他名单记录，请联系老师";}
        else{binding="available";message="已找到你的名单记录，请核对姓名与学号后提交加入申请";}
        Map<String,Object>out=new LinkedHashMap<>();out.put("lookup_token",List.of("available","pending").contains(binding)?lookupToken(userId,tenant,person):"");out.put("tenant_code",t[1]==null?"":t[1]);out.put("tenant_name",t[2]);out.put("masked_name",maskName((String)p.get("name")));out.put("personnel_number_masked",maskNumber(number));out.put("organizations",repository.organizationNames(person));out.put("binding",binding);out.put("message",message);return out;
    }

    @Transactional
    public Map<String,Object> join(JoinRequest body,Long userId){
        Jwt jwt;try{jwt=decoder.decode(body.lookup_token());}catch(Exception e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"查询结果已过期，请重新查找");}
        if(!"join_lookup".equals(jwt.getClaimAsString("type"))||!Long.toString(userId).equals(jwt.getSubject()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"查询结果无效，请重新查找");
        long tenantId=jwt.getClaim("tenant_id"),personId=jwt.getClaim("person_id");
        var rows=repository.lockTenantPerson(tenantId,personId);
        if(rows.isEmpty()||(Boolean)rows.getFirst()[2]||(Boolean)rows.getFirst()[3])throw conflict("租户或名单记录已不可用");Object[]r=rows.getFirst();if((Boolean)r[5])throw conflict("该名单记录已停用，请联系老师或管理员");if(userId.equals(r[6]))throw conflict("这个账号已经绑定了该名单记录");if(r[6]!=null)throw conflict("该名单已绑定其他账号，如有疑问请联系老师");
        if(repository.bindingCount(tenantId,userId)>0)throw conflict("你的账号在本租户已绑定其他名单记录，请联系老师");
        var pending=repository.lockPending(personId);
        if(!pending.isEmpty()){if(pending.getFirst()[1]==userId)return repository.requestOut(pending.getFirst()[0]);throw conflict("该名单已有待审核的申请，请等待审核结果");}
        try{long id=repository.createRequest(tenantId,personId,userId);return repository.requestOut(id);}catch(org.springframework.dao.DataIntegrityViolationException e){throw conflict("申请已存在，请刷新后再试");}
    }

    
    public List<Map<String,Object>> mine(Long userId) { return repository.mine(userId); }
    public List<Map<String,Object>> requests(Long userId) { return repository.requests(userId); }

    @Transactional
    public Map<String,Object> withdraw(long requestId,Long userId){var rows=repository.lockRequestStatus(requestId,userId);if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"申请不存在");if(!"pending".equals(rows.getFirst()))throw conflict("只有待审核的申请可以撤回");repository.withdraw(requestId);return repository.requestOut(requestId);}

    private String lookupToken(long user,long tenant,long person){Instant now=Instant.now();return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(),JwtClaimsSet.builder().subject(Long.toString(user)).claim("type","join_lookup").claim("tenant_id",tenant).claim("person_id",person).issuedAt(now).expiresAt(now.plusSeconds(1800)).build())).getTokenValue();}
    private void throttle(long user){String subject=sha256("join-lookup:"+user),ip=sha256("join-lookup");advisoryLock(subject);var rows=repository.throttleHistory(subject);if(!rows.isEmpty()){Object[]r=rows.getFirst();if(r[0]!=null&&((Instant)r[0]).isAfter(Instant.now().minusSeconds(5)))throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"查询过于频繁，请稍后再试");if((Long)r[1]>=60)throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"查询次数过多，请一小时后再试");}repository.recordLookup(subject,ip);}
    private void advisoryLock(String key){try{byte[]hash=MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));repository.advisoryLock(java.nio.ByteBuffer.wrap(hash).getLong());}catch(Exception e){throw new IllegalStateException("Could not lock tenant lookup throttle",e);}}
    private String sha256(String s){try{return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}catch(Exception e){throw new IllegalStateException(e);}}
    private String maskName(String s){s=s==null?"":s.strip();return s.length()<=1?"*":s.substring(0,1)+"*".repeat(s.length()-1);}private String maskNumber(String s){return s.length()<=4?"****":s.substring(0,2)+"*".repeat(s.length()-4)+s.substring(s.length()-2);}
    private ResponseStatusException conflict(String s){return new ResponseStatusException(HttpStatus.CONFLICT,s);}
}
