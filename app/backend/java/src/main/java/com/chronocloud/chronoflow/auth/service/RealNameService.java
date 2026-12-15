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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Real-name verification state machine: IDLE -> STARTING -> PENDING ->
 * VERIFIED/IDLE. The external provider is always called outside database
 * transactions and without holding the user row lock; short transactions only
 * reserve, confirm or apply a transition.
 */
@org.springframework.stereotype.Service
public class RealNameService {
    private static final Duration RESERVATION_LEASE = Duration.ofMinutes(2);
    private static final Duration PENDING_LEASE = Duration.ofMinutes(30);

    private final RealNameMapper mapper;
    private final ProfileDataService data;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_ID:}") private String key;
    @Value("${ALIYUN_CLOUDAUTH_ACCESS_KEY_SECRET:}") private String secret;
    @Value("${ALIYUN_CLOUDAUTH_SCENE_ID:0}") private long scene;
    @Value("${ALIYUN_CLOUDAUTH_ENDPOINT:cloudauth.cn-shanghai.aliyuncs.com}") private String endpoint;
    @Value("${REALNAME_RETURN_URL:https://www.aliyun.com}") private String returnUrl;

    public RealNameService(RealNameMapper mapper, ProfileDataService data, ObjectMapper json,
            PlatformTransactionManager manager) {
        this.mapper=mapper; this.data=data; this.json=json;
        this.transactions=new TransactionTemplate(manager);
    }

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

        // Phase 1: short transaction reserving the attempt (no external call).
        transactions.executeWithoutResult(status -> {
            mapper.lockUser(user);
            checkStartAllowed(user, fingerprint);
            mapper.beginPending(user);
        });

        String certifyId, certifyUrl;
        // Phase 2: external provider call, no locks or transaction held.
        try {
            byte[] random=new byte[16]; new java.security.SecureRandom().nextBytes(random);
            var req=new InitFaceVerifyRequest().setSceneId(scene).setOuterOrderNo(HexFormat.of().formatHex(random)).setProductCode("ID_PRO").setModel("MOVE_ACTION").setCertType("IDENTITY_CARD").setCertName(name).setCertNo(id).setReturnUrl(returnUrl).setMetaInfo(meta).setUserId(Long.toString(user));
            var response=client().initFaceVerifyWithOptions(req,runtime());
            if (response==null || response.body==null || !"200".equals(response.body.code) || response.body.resultObject==null || response.body.resultObject.certifyId==null || response.body.resultObject.certifyUrl==null) throw new IllegalStateException();
            certifyId=response.body.resultObject.certifyId; certifyUrl=response.body.resultObject.certifyUrl;
        } catch (Exception e) {
            // Compensation: release the reservation so the user can retry at once.
            abortReservation(user);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"实名认证暂时无法发起，请稍后重试");
        }

        // Phase 3: short transaction storing the provider reference.
        try {
            String finalCertifyId = certifyId;
            transactions.executeWithoutResult(status -> {
                mapper.lockUser(user);
                RealNameMapper.Verification existing=mapper.verification(user);
                if (existing!=null && existing.verified()) throw new ResponseStatusException(HttpStatus.CONFLICT,"当前账号已完成实名认证");
                if (mapper.usedByAnother(user, fingerprint)) {
                    mapper.abortPending(user);
                    throw new ResponseStatusException(HttpStatus.CONFLICT,"该身份信息已用于其他账号实名认证");
                }
                mapper.savePending(user, finalCertifyId, encryptedName, encryptedId, fingerprint);
            });
        } catch (org.springframework.dao.DuplicateKeyException e) {
            abortReservation(user);
            throw new ResponseStatusException(HttpStatus.CONFLICT,"该身份信息已用于其他账号实名认证");
        } catch (ResponseStatusException e) {
            throw e;
        }
        return Map.of("certify_id",certifyId,"certify_url",certifyUrl,"return_url",returnUrl,"status","pending");
    }

    private void checkStartAllowed(long user, String fingerprint) {
        RealNameMapper.Verification existing=mapper.verification(user);
        if (existing!=null && existing.verified()) throw new ResponseStatusException(HttpStatus.CONFLICT,"当前账号已完成实名认证");
        if (existing!=null) {
            OffsetDateTime updated=existing.updatedAt();
            if (existing.certifyId()!=null && updated!=null
                    && updated.isAfter(OffsetDateTime.now().minus(PENDING_LEASE))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,"已有实名认证正在处理中，请先查询结果");
            }
            if (existing.certifyId()==null && updated!=null
                    && updated.isAfter(OffsetDateTime.now().minus(RESERVATION_LEASE))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,"实名认证正在发起中，请稍后重试");
            }
        }
        if (mapper.usedByAnother(user,fingerprint)) throw new ResponseStatusException(HttpStatus.CONFLICT,"该身份信息已用于其他账号实名认证");
    }

    private void abortReservation(long user) {
        try {
            transactions.executeWithoutResult(status -> {
                mapper.lockUser(user);
                mapper.abortPending(user);
            });
        } catch (RuntimeException ignored) { /* The reservation lease expires on its own. */ }
    }

    public Map<String,Object> result(long user) {
        RealNameMapper.Verification v=mapper.verification(user);
        if(v==null) return result("unverified",false,"尚未发起实名认证");
        if(v.verified()) return result("verified",true,"实名认证已完成");
        if(v.certifyId()==null) {
            if(v.updatedAt()!=null && v.updatedAt().isAfter(OffsetDateTime.now().minus(RESERVATION_LEASE)))
                return result("pending",false,"实名认证正在发起，请稍后查询");
            return result("unverified",false,"尚未发起实名认证");
        }
        configured(); String passed;
        // External call outside any transaction/user-row lock.
        try {
            var response=client().describeFaceVerifyWithOptions(new DescribeFaceVerifyRequest().setSceneId(scene).setCertifyId(v.certifyId()),runtime());
            if(response==null || response.body==null || !"200".equals(response.body.code) || response.body.resultObject==null) throw new IllegalStateException();
            passed=response.body.resultObject.passed;
        } catch(Exception e) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"暂时无法查询认证结果，请稍后重试"); }
        boolean verified="T".equalsIgnoreCase(passed), failed="F".equalsIgnoreCase(passed);
        if(!verified && !failed) return result("pending",false,"认证处理中，请稍后查询");
        String certifyId=v.certifyId();
        Boolean applied = transactions.execute(status -> {
            mapper.lockUser(user);
            RealNameMapper.Verification current=mapper.verification(user);
            if(current==null || !Objects.equals(current.certifyId(),certifyId)) return false;
            if(verified) mapper.markVerifiedIfPending(user,certifyId);
            else mapper.clearFailedIfPending(user,certifyId);
            return true;
        });
        if(!Boolean.TRUE.equals(applied)) return result("pending",false,"认证状态已更新，请刷新后重试");
        if(verified) return result("verified",true,"实名认证已完成");
        return result("unverified",false,"本次认证未通过，请重新提交");
    }

    private Map<String,Object> result(String status,boolean verified,String message) { return Map.of("status",status,"verified",verified,"message",message); }
}
