package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.RealNameMapper;
import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.chronocloud.chronoflow.auth.model.RealNameResponses.ResultResponse;
import com.chronocloud.chronoflow.auth.model.RealNameResponses.StartResponse;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.aliyun.cloudauth20190307.Client;
import com.aliyun.cloudauth20190307.models.DescribeFaceVerifyRequest;
import com.aliyun.cloudauth20190307.models.InitFaceVerifyRequest;
import com.aliyun.teaopenapi.models.Config;
import com.aliyun.teautil.models.RuntimeOptions;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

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
    private final RealNameSupport support;
    private final ObjectMapper json;
    private final TransactionTemplate transactions;

    public RealNameService(RealNameMapper mapper, RealNameSupport support, ObjectMapper json,
            PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.support = support;
        this.json = json;
        this.transactions = new TransactionTemplate(manager);
    }

    private Client client() throws Exception {
        return new Client(new Config().setAccessKeyId(support.accessKeyId())
                .setAccessKeySecret(support.accessKeySecret()).setEndpoint(support.endpoint()));
    }

    private RuntimeOptions runtime() {
        return new RuntimeOptions().setConnectTimeout(10000).setReadTimeout(10000);
    }

    private void configured() {
        if (!support.configured()) throw ApiException.serviceUnavailable("实名认证服务尚未配置");
    }

    static boolean validId(String id) {
        if (!id.matches("[0-9]{17}[0-9X]")) return false;
        try {
            LocalDate.parse(id.substring(6, 14), DateTimeFormatter.BASIC_ISO_DATE);
        } catch (Exception e) {
            return false;
        }
        int[] weights = {7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2};
        int sum = 0;
        for (int i = 0; i < 17; i++) sum += (id.charAt(i) - '0') * weights[i];
        return "10X98765432".charAt(sum % 11) == id.charAt(17);
    }

    public StartResponse start(long user, RealNameRequest body) throws Exception {
        configured();
        String name = body.realName().strip();
        String id = body.idNumber().strip().toUpperCase(Locale.ROOT);
        if (name.codePointCount(0, name.length()) < 2) throw ApiException.unprocessable("请输入有效的姓名");
        if (!validId(id)) throw ApiException.unprocessable("请输入有效的 18 位身份证号码");
        String meta = json.writeValueAsString(body.metaInfo());
        if (body.metaInfo().isEmpty() || meta.length() > 4096) {
            throw ApiException.unprocessable("无法获取设备认证信息，请重试");
        }
        String encryptedName;
        String encryptedId;
        String fingerprint;
        try {
            encryptedName = support.encrypt(name);
            encryptedId = support.encrypt(id);
            fingerprint = support.identityFingerprint(id);
        } catch (Exception e) {
            throw ApiException.serviceUnavailable("实名认证安全密钥配置无效");
        }

        transactions.executeWithoutResult(status -> {
            mapper.lockUser(user);
            checkStartAllowed(user, fingerprint);
            mapper.beginPending(user);
        });

        String certifyId;
        String certifyUrl;
        try {
            byte[] random = new byte[16];
            new java.security.SecureRandom().nextBytes(random);
            var req = new InitFaceVerifyRequest().setSceneId(support.sceneId())
                    .setOuterOrderNo(HexFormat.of().formatHex(random)).setProductCode("ID_PRO")
                    .setModel("MOVE_ACTION").setCertType("IDENTITY_CARD").setCertName(name)
                    .setCertNo(id).setReturnUrl(support.returnUrl()).setMetaInfo(meta)
                    .setUserId(Long.toString(user));
            var response = client().initFaceVerifyWithOptions(req, runtime());
            if (response == null || response.body == null || !"200".equals(response.body.code)
                    || response.body.resultObject == null || response.body.resultObject.certifyId == null
                    || response.body.resultObject.certifyUrl == null) {
                throw new IllegalStateException();
            }
            certifyId = response.body.resultObject.certifyId;
            certifyUrl = response.body.resultObject.certifyUrl;
        } catch (Exception e) {
            abortReservation(user);
            throw ApiException.badGateway("实名认证暂时无法发起，请稍后重试");
        }

        try {
            String finalCertifyId = certifyId;
            transactions.executeWithoutResult(status -> {
                mapper.lockUser(user);
                RealNameMapper.Verification existing = mapper.verification(user);
                if (existing != null && existing.verified()) {
                    throw ApiException.conflict("当前账号已完成实名认证");
                }
                if (mapper.usedByAnother(user, fingerprint)) {
                    mapper.abortPending(user);
                    throw ApiException.conflict("该身份信息已用于其他账号实名认证");
                }
                mapper.savePending(user, finalCertifyId, encryptedName, encryptedId, fingerprint);
            });
        } catch (org.springframework.dao.DuplicateKeyException e) {
            abortReservation(user);
            throw ApiException.conflict("该身份信息已用于其他账号实名认证");
        }
        return new StartResponse(certifyId, certifyUrl, support.returnUrl(), "pending");
    }

    private void checkStartAllowed(long user, String fingerprint) {
        RealNameMapper.Verification existing = mapper.verification(user);
        if (existing != null && existing.verified()) throw ApiException.conflict("当前账号已完成实名认证");
        if (existing != null) {
            OffsetDateTime updated = existing.updatedAt();
            if (existing.certifyId() != null && updated != null
                    && updated.isAfter(OffsetDateTime.now().minus(PENDING_LEASE))) {
                throw ApiException.conflict("已有实名认证正在处理中，请先查询结果");
            }
            if (existing.certifyId() == null && updated != null
                    && updated.isAfter(OffsetDateTime.now().minus(RESERVATION_LEASE))) {
                throw ApiException.conflict("实名认证正在发起中，请稍后重试");
            }
        }
        if (mapper.usedByAnother(user, fingerprint)) throw ApiException.conflict("该身份信息已用于其他账号实名认证");
    }

    private void abortReservation(long user) {
        try {
            transactions.executeWithoutResult(status -> {
                mapper.lockUser(user);
                mapper.abortPending(user);
            });
        } catch (RuntimeException ignored) {
            /* The reservation lease expires on its own. */
        }
    }

    public ResultResponse result(long user) {
        RealNameMapper.Verification v = mapper.verification(user);
        if (v == null) return result("unverified", false, "尚未发起实名认证");
        if (v.verified()) return result("verified", true, "实名认证已完成");
        if (v.certifyId() == null) {
            if (v.updatedAt() != null && v.updatedAt().isAfter(OffsetDateTime.now().minus(RESERVATION_LEASE))) {
                return result("pending", false, "实名认证正在发起，请稍后查询");
            }
            return result("unverified", false, "尚未发起实名认证");
        }
        configured();
        String passed;
        try {
            var response = client().describeFaceVerifyWithOptions(
                    new DescribeFaceVerifyRequest().setSceneId(support.sceneId()).setCertifyId(v.certifyId()), runtime());
            if (response == null || response.body == null || !"200".equals(response.body.code)
                    || response.body.resultObject == null) {
                throw new IllegalStateException();
            }
            passed = response.body.resultObject.passed;
        } catch (Exception e) {
            throw ApiException.badGateway("暂时无法查询认证结果，请稍后重试");
        }
        boolean verified = "T".equalsIgnoreCase(passed);
        boolean failed = "F".equalsIgnoreCase(passed);
        if (!verified && !failed) return result("pending", false, "认证处理中，请稍后查询");
        String certifyId = v.certifyId();
        Boolean applied = transactions.execute(status -> {
            mapper.lockUser(user);
            RealNameMapper.Verification current = mapper.verification(user);
            if (current == null || !Objects.equals(current.certifyId(), certifyId)) return false;
            if (verified) mapper.markVerifiedIfPending(user, certifyId);
            else mapper.clearFailedIfPending(user, certifyId);
            return true;
        });
        if (!Boolean.TRUE.equals(applied)) return result("pending", false, "认证状态已更新，请刷新后重试");
        if (verified) return result("verified", true, "实名认证已完成");
        return result("unverified", false, "本次认证未通过，请重新提交");
    }

    private ResultResponse result(String status, boolean verified, String message) {
        return new ResultResponse(status, verified, message);
    }
}
