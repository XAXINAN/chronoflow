package com.chronocloud.chronoflow.auth.service;

import com.aliyun.dysmsapi20170525.Client;
import com.aliyun.dysmsapi20170525.models.SendSmsRequest;
import com.aliyun.teaopenapi.models.Config;
import com.aliyun.teautil.models.RuntimeOptions;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SmsDeliveryService {
    @Value("${SMS_PROVIDER:}") private String provider;
    @Value("${ALIYUN_SMS_ACCESS_KEY_ID:}") private String accessKeyId;
    @Value("${ALIYUN_SMS_ACCESS_KEY_SECRET:}") private String accessKeySecret;
    @Value("${ALIYUN_SMS_SIGN_NAME:}") private String signName;
    @Value("${ALIYUN_SMS_TEMPLATE_CODE:}") private String templateCode;
    @Value("${APP_ENV:development}") private String appEnv;
    @Value("${DEV_OTP:123456}") private String devOtp;

    public String developmentCode() {
        if ("aliyun".equalsIgnoreCase(provider)) {
            if (!aliyunConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "短信服务配置不完整");
            return null;
        }
        if (!"development".equalsIgnoreCase(appEnv))
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "SMS provider is not configured");
        if (devOtp == null || devOtp.isBlank())
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "DEV_OTP is not configured");
        return devOtp;
    }

    public void send(String phone, String code) {
        if ("aliyun".equalsIgnoreCase(provider)) {
            if (accessKeyId.isBlank() || accessKeySecret.isBlank() || signName.isBlank() || templateCode.isBlank())
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "短信服务配置不完整");
            try {
                Config config = new Config().setAccessKeyId(accessKeyId).setAccessKeySecret(accessKeySecret);
                config.endpoint = "dysmsapi.aliyuncs.com";
                Client client = new Client(config);
                var request = new SendSmsRequest().setPhoneNumbers(phone).setSignName(signName)
                        .setTemplateCode(templateCode).setTemplateParam(new com.fasterxml.jackson.databind.ObjectMapper()
                                .writeValueAsString(Map.of("code", code)));
                var response = client.sendSmsWithOptions(request, new RuntimeOptions().setConnectTimeout(10000).setReadTimeout(10000));
                if (response == null || response.getBody() == null || !"OK".equals(response.getBody().getCode()))
                    throw new IllegalStateException("SMS provider rejected the request");
                return;
            } catch (Exception exception) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "短信发送失败，请稍后重试");
            }
        }
        developmentCode();
    }

    public boolean aliyunConfigured() {
        return "aliyun".equalsIgnoreCase(provider) && !accessKeyId.isBlank() && !accessKeySecret.isBlank()
                && !signName.isBlank() && !templateCode.isBlank();
    }
}
