package com.chronocloud.chronoflow.auth.service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.Map;
import java.util.TreeMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class EmailDeliveryService {
    @Value("${MAIL_PROVIDER:}") private String provider;
    @Value("${ALIYUN_DM_ACCESS_KEY_ID:}") private String aliyunKeyId;
    @Value("${ALIYUN_DM_ACCESS_KEY_SECRET:}") private String aliyunKeySecret;
    @Value("${ALIYUN_DM_ACCOUNT_NAME:}") private String aliyunAccount;
    @Value("${ALIYUN_DM_FROM_ALIAS:}") private String aliyunAlias;
    @Value("${EMAIL_SMTP_HOST:}") private String smtpHost;
    @Value("${EMAIL_SMTP_PORT:587}") private int smtpPort;
    @Value("${EMAIL_SMTP_USERNAME:}") private String smtpUsername;
    @Value("${EMAIL_SMTP_PASSWORD:}") private String smtpPassword;
    @Value("${EMAIL_FROM:}") private String emailFrom;
    @Value("${EMAIL_USE_STARTTLS:true}") private boolean startTls;

    public boolean configured() {
        if (isDirectMail()) return !aliyunKeyId.isBlank()&&!aliyunKeySecret.isBlank()&&!aliyunAccount.isBlank();
        return !smtpHost.isBlank()&&(!emailFrom.isBlank()||!smtpUsername.isBlank());
    }

    public void send(String email,String code) {
        try {
            if (isDirectMail()) sendDirectMail(email,code); else sendSmtp(email,code);
        } catch (Exception ex) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"验证码邮件发送失败，请稍后重试");
        }
    }

    private boolean isDirectMail() {
        return "aliyun".equalsIgnoreCase(provider)||"directmail".equalsIgnoreCase(provider)||"aliyun_directmail".equalsIgnoreCase(provider);
    }

    private void sendSmtp(String email,String code) {
        JavaMailSenderImpl sender=new JavaMailSenderImpl(); sender.setHost(smtpHost); sender.setPort(smtpPort);
        sender.setUsername(smtpUsername); sender.setPassword(smtpPassword); sender.setDefaultEncoding("UTF-8");
        var props=sender.getJavaMailProperties(); props.put("mail.smtp.auth",!smtpUsername.isBlank());
        props.put("mail.smtp.starttls.enable",startTls); props.put("mail.smtp.starttls.required",startTls); props.put("mail.smtp.connectiontimeout","10000");
        props.put("mail.smtp.timeout","10000"); props.put("mail.smtp.writetimeout","10000");
        SimpleMailMessage message=new SimpleMailMessage(); message.setFrom(emailFrom.isBlank()?smtpUsername:emailFrom);
        message.setTo(email); message.setSubject("时纪流邮箱验证码");
        message.setText("您的邮箱绑定验证码是："+code+"，5 分钟内有效。若非本人操作，请忽略此邮件。"); sender.send(message);
    }

    private void sendDirectMail(String email,String code) throws Exception {
        Map<String,String> params=new TreeMap<>(); params.put("AccessKeyId",aliyunKeyId); params.put("AccountName",aliyunAccount);
        params.put("Action","SingleSendMail"); params.put("AddressType","1"); params.put("Format","JSON");
        params.put("RegionId","cn-hangzhou"); params.put("ReplyToAddress","true"); params.put("SignatureMethod","HMAC-SHA1");
        params.put("SignatureNonce",java.util.UUID.randomUUID().toString()); params.put("SignatureVersion","1.0");
        params.put("Subject","时纪流邮箱验证码"); params.put("TextBody","您的邮箱绑定验证码是："+code+"，5 分钟内有效。若非本人操作，请忽略此邮件。");
        params.put("Timestamp",DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'").withZone(ZoneOffset.UTC).format(Instant.now()));
        params.put("ToAddress",email); params.put("Version","2015-11-23"); if(!aliyunAlias.isBlank()) params.put("FromAlias",aliyunAlias);
        String canonical=params.entrySet().stream().map(e->encode(e.getKey())+"="+encode(e.getValue())).collect(java.util.stream.Collectors.joining("&"));
        Mac mac=Mac.getInstance("HmacSHA1"); mac.init(new SecretKeySpec((aliyunKeySecret+"&").getBytes(StandardCharsets.UTF_8),"HmacSHA1"));
        params.put("Signature",Base64.getEncoder().encodeToString(mac.doFinal(("POST&%2F&"+encode(canonical)).getBytes(StandardCharsets.UTF_8))));
        String form=params.entrySet().stream().map(e->encode(e.getKey())+"="+encode(e.getValue())).collect(java.util.stream.Collectors.joining("&"));
        HttpRequest request=HttpRequest.newBuilder(URI.create("https://dm.aliyuncs.com/" )).timeout(Duration.ofSeconds(10))
                .header("Content-Type","application/x-www-form-urlencoded; charset=utf-8")
                .POST(HttpRequest.BodyPublishers.ofString(form)).build();
        HttpResponse<String> response=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build()
                .send(request,HttpResponse.BodyHandlers.ofString());
        if(response.statusCode()<200||response.statusCode()>=300||response.body().contains("\"Code\""))
            throw new IllegalStateException("DirectMail rejected the request");
    }

    private String encode(String value) {
        return URLEncoder.encode(value,StandardCharsets.UTF_8).replace("+","%20").replace("%7E","~").replace("*","%2A");
    }
}
