package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.chronocloud.chronoflow.auth.mapper.RealNameMapper;

import com.aliyun.cloudauth20190307.Client;
import com.aliyun.cloudauth20190307.models.*;
import com.aliyun.teaopenapi.models.Config;
import com.aliyun.teautil.models.RuntimeOptions;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class RealNameService {
    private final RealNameMapper mapper;
    private final ProfileDataService data;
    private final ObjectMapper json;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_ID:}") private String key;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET:}") private String secret;
    @Value("${ALIYUN_CLOUDAUTH_SCENE_ID:0}") private long scene;
    @Value("${ALIYUN_CLOUDAUTH_ENDPOINT:cloudauth.cn-shanghai.aliyuncs.com}") private String endpoint;
    @Value("${REALNAME_RETURN_URL:https://www.aliyun.com}") private String returnUrl;
    public RealNameService(RealNameMapper mapper, ProfileDataService data, ObjectMapper json) { this.mapper=mapper; this.data=data; this.json=json; }
    private Client client() throws Exception { return new Client(new Config().setAccessKeyId(key).setAccessKeySecret(secret).setEndpoint(endpoint)); }
    private RuntimeOptions runtime() { return new RuntimeOptions().setConnectTimeout(10000).setReadTimeout(10000); }
    private void configured() { if (!data.realNameConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"实名认证服务尚未配置"); }
    static boolean validId(String id) {
        if (!id.matches("[0-9]{17}[0-9X]")) return false;
        try { LocalDate.parse(id.substring(6,14), DateTimeFormatter.BASIC_ISO_DATE); } catch (Exception e) { return false; }
        int[] weights={7,9,10,5,8,4,2,1,6,3,7,9,10,5,8,4,2}; int sum=0;
        for(int i=0;i<17;i++) sum+=(id.charAt(i)-'0')*weights[i];
        return "10X98765432".charAt(sum%11)==id.charAt(17);
    }
    @Transactional
    public Map<String,Object> start(long user, RealNameRequest body) throws Exception {
        configured();
        String name=body.realName().strip(), id=body.idNumber().strip().toUpperCase(Locale.ROOT);
        if (name.codePointCount(0, name.length()) < 2) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"请输入有效的姓名");
        if (!validId(id)) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"请输入有效的 18 位身份证号码");
        String meta=json.writeValueAsString(body.metaInfo());
        if (body.metaInfo().isEmpty() || meta.length()>4096) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"无法获取设备认证信息，请重试");
        String encryptedName, encryptedId, fingerprint;
        try { encryptedName=data.encrypt(name); encryptedId=data.encrypt(id); fingerprint=data.identityFingerprint(id); }
        catch (Exception e) { throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"实名认证安全密钥配置无效"); }
        mapper.lockUser(user);
        RealNameMapper.Verification existing=mapper.verification(user);
        if (existing!=null && existing.verified()) throw new ResponseStatusException(HttpStatus.CONFLICT,"当前账号已完成实名认证");
        if (existing!=null && existing.certifyId()!=null && existing.updatedAt().isAfter(OffsetDateTime.now().minusMinutes(30))) throw new ResponseStatusException(HttpStatus.CONFLICT,"已有实名认证正在处理中，请先查询结果");
        if (mapper.usedByAnother(user,fingerprint)) throw new ResponseStatusException(HttpStatus.CONFLICT,"该身份信息已用于其他账号实名认证");
        String certifyId, certifyUrl;
        try {
            byte[] random=new byte[16]; new java.security.SecureRandom().nextBytes(random);
            var req=new InitFaceVerifyRequest().setSceneId(scene).setOuterOrderNo(HexFormat.of().formatHex(random)).setProductCode("ID_PRO").setModel("MOVE_ACTION").setCertType("IDENTITY_CARD").setCertName(name).setCertNo(id).setReturnUrl(returnUrl).setMetaInfo(meta).setUserId(Long.toString(user));
            var response=client().initFaceVerifyWithOptions(req,runtime());
            if (response==null || response.body==null || !"200".equals(response.body.code) || response.body.resultObject==null || response.body.resultObject.certifyId==null || response.body.resultObject.certifyUrl==null) throw new IllegalStateException();
            certifyId=response.body.resultObject.certifyId; certifyUrl=response.body.resultObject.certifyUrl;
        } catch (Exception e) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"实名认证暂时无法发起，请稍后重试"); }
        try { mapper.savePending(user,certifyId,encryptedName,encryptedId,fingerprint); }
        catch (org.springframework.dao.DuplicateKeyException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,"该身份信息已用于其他账号实名认证"); }
        return Map.of("certify_id",certifyId,"certify_url",certifyUrl,"return_url",returnUrl,"status","pending");
    }
    @Transactional
    public Map<String,Object> result(long user) {
        mapper.lockUser(user);
        RealNameMapper.Verification v=mapper.verification(user);
        if(v==null || v.certifyId()==null) return result("unverified",false,"尚未发起实名认证");
        if(v.verified()) return result("verified",true,"实名认证已完成");
        configured(); String passed;
        try {
            var response=client().describeFaceVerifyWithOptions(new DescribeFaceVerifyRequest().setSceneId(scene).setCertifyId(v.certifyId()),runtime());
            if(response==null || response.body==null || !"200".equals(response.body.code) || response.body.resultObject==null) throw new IllegalStateException();
            passed=response.body.resultObject.passed;
        } catch(Exception e) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"暂时无法查询认证结果，请稍后重试"); }
        if("T".equalsIgnoreCase(passed)) { mapper.markVerified(user); return result("verified",true,"实名认证已完成"); }
        if("F".equalsIgnoreCase(passed)) { mapper.clearFailed(user); return result("unverified",false,"本次认证未通过，请重新提交"); }
        return result("pending",false,"认证处理中，请稍后查询");
    }
    private Map<String,Object> result(String status,boolean verified,String message) { return Map.of("status",status,"verified",verified,"message",message); }
}
