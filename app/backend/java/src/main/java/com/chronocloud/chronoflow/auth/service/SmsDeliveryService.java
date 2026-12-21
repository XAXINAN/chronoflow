package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import com.aliyun.dysmsapi20170525.Client;
import com.aliyun.dysmsapi20170525.models.SendSmsRequest;
import com.aliyun.dysmsapi20170525.models.SendSmsResponseBody;
import com.aliyun.teaopenapi.models.Config;
import com.aliyun.teautil.models.RuntimeOptions;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class SmsDeliveryService {
    private static final Logger log = LoggerFactory.getLogger(SmsDeliveryService.class);
    @Value("${SMS_PROVIDER:}") private String provider;
    @Value("${ALIYUN_SMS_ACCESS_KEY_ID:}") private String accessKeyId;
    @Value("${ALIYUN_SMS_ACCESS_KEY_SECRET:}") private String accessKeySecret;
    @Value("${ALIYUN_SMS_SIGN_NAME:}") private String signName;
    @Value("${ALIYUN_SMS_TEMPLATE_CODE:}") private String templateCode;
    @Value("${APP_ENV:development}") private String appEnv;
    @Value("${DEV_OTP:123456}") private String devOtp;

    public String developmentCode() {
        if ("aliyun".equalsIgnoreCase(provider)) {
            if (!aliyunConfigured()) throw ApiException.serviceUnavailable("短信服务配置不完整");
            return null;
        }
        if (!"development".equalsIgnoreCase(appEnv))
            throw ApiException.serviceUnavailable("SMS provider is not configured");
        if (devOtp == null || devOtp.isBlank())
            throw ApiException.serviceUnavailable("DEV_OTP is not configured");
        return devOtp;
    }

    public void send(String phone, String code) {
        if ("aliyun".equalsIgnoreCase(provider)) {
            if (accessKeyId.isBlank() || accessKeySecret.isBlank() || signName.isBlank() || templateCode.isBlank())
                throw ApiException.serviceUnavailable("短信服务配置不完整");
            SendSmsResponseBody body = deliver(phone, code);
            if (body == null) {
                log.warn("Aliyun SMS returned no response body for {}", maskPhone(phone));
                throw ApiException.badGateway("短信发送失败，请稍后重试");
            }
            if (!"OK".equals(body.getCode())) {
                // 记录服务商返回的 code/message（不含验证码与密钥），否则统一的 502 无法定位原因。
                log.warn("Aliyun SMS rejected for {}: code={}, message={}",
                        maskPhone(phone), body.getCode(), body.getMessage());
                throw providerFailure(body.getCode());
            }
            return;
        }
        developmentCode();
    }

    /** 调用阿里云短信接口；传输层异常与业务拒绝分开处理，便于界面给出可操作的提示。 */
    private SendSmsResponseBody deliver(String phone, String code) {
        try {
            Config config = new Config().setAccessKeyId(accessKeyId).setAccessKeySecret(accessKeySecret);
            config.endpoint = "dysmsapi.aliyuncs.com";
            Client client = new Client(config);
            var request = new SendSmsRequest().setPhoneNumbers(phone).setSignName(signName)
                    .setTemplateCode(templateCode).setTemplateParam(new com.fasterxml.jackson.databind.ObjectMapper()
                            .writeValueAsString(Map.of("code", code)));
            var response = client.sendSmsWithOptions(request, new RuntimeOptions().setConnectTimeout(10000).setReadTimeout(10000));
            return response == null ? null : response.getBody();
        } catch (Exception exception) {
            log.warn("Aliyun SMS delivery failed for {}: {}", maskPhone(phone), exception.toString());
            throw ApiException.badGateway("短信发送失败，请稍后重试");
        }
    }

    private static ApiException providerFailure(String providerCode) {
        if ("isv.BUSINESS_LIMIT_CONTROL".equals(providerCode))
            return ApiException.tooManyRequests("该手机号今日获取验证码次数已达上限，请明日再试或更换手机号");
        if ("isv.MOBILE_NUMBER_ILLEGAL".equals(providerCode))
            return ApiException.badRequest("手机号码格式不正确，请检查后重试");
        if ("isv.AMOUNT_NOT_ENOUGH".equals(providerCode))
            return ApiException.serviceUnavailable("短信服务余额不足，请联系管理员");
        return ApiException.badGateway("短信发送失败，请稍后重试");
    }

    /** 日志只保留末四位，避免完整手机号进入日志。 */
    private static String maskPhone(String phone) {
        return phone == null || phone.length() <= 4 ? "****" : "****" + phone.substring(phone.length() - 4);
    }

    public boolean aliyunConfigured() {
        return "aliyun".equalsIgnoreCase(provider) && !accessKeyId.isBlank() && !accessKeySecret.isBlank()
                && !signName.isBlank() && !templateCode.isBlank();
    }
}
