package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.auth.service.*;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.PersonalPasswordMapper;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
@Service
public class PersonalPasswordService {
    private static final String DUMMY_HASH="$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
    private final PersonalPasswordMapper mapper;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    private final com.chronocloud.chronoflow.auth.service.UserTokenVersions tokenVersions;
    private final DepartmentLoginService login;
    private final TransactionTemplate transactions;
    private final BCryptPasswordEncoder passwords=new BCryptPasswordEncoder();
    public PersonalPasswordService(PersonalPasswordMapper mapper,VerificationChallengeService challenges,SmsDeliveryService sms,SmsOutboxService outbox,com.chronocloud.chronoflow.auth.service.UserTokenVersions tokenVersions,DepartmentLoginService login,PlatformTransactionManager manager){this.mapper=mapper;this.challenges=challenges;this.sms=sms;this.outbox=outbox;this.tokenVersions=tokenVersions;this.login=login;this.transactions=new TransactionTemplate(manager);}
    @Transactional
    public Map<String,String> requestCode(long user,String ip){
        String phone=mapper.lockPhone(user);if(phone==null) throw forbidden();
        String code=sms.developmentCode();boolean development=code!=null;
        if(!development)code=VerificationCodes.sixDigits();
        challenges.issue("personal-password",user+":"+phone,ip==null?"unknown":ip,code);
        if(!development){outbox.schedule(null,"personal-password",user+":"+phone,phone,code);return Map.of("message","验证码已发送");}
        return Map.of("message","开发验证码已生成","development_code",code);
    }
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void setPassword(long user,String code,String password){
        if(password==null || password.length()<12 || password.getBytes(StandardCharsets.UTF_8).length>72) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"密码长度须至少 12 字符，且不超过 72 字节");
        String phone=mapper.lockPhone(user);if(phone==null)throw forbidden();
        challenges.verify("personal-password",user+":"+phone,code);
        mapper.save(user,passwords.encode(password));
        // 改密后使既有令牌失效，避免泄露的旧会话继续可用（第 59 项）。
        tokenVersions.invalidateAll(user);
    }
    public Map<String,Object> authenticate(String phone,String password,String ip){
        return login.issueForUser(authenticateUser(phone,password,ip).userId());
    }
    public AuthenticatedUser authenticateUser(String phone,String password,String ip){
        String number=phone.strip();
        if (password.getBytes(StandardCharsets.UTF_8).length>72) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"密码长度超限");
        LoginResult result=transactions.execute(status -> {
            String subject=challenges.digest("department-password:"+number), address=challenges.digest("department-password-ip:"+(ip==null?"unknown":ip));
            List.of("ip:"+address,"subject:"+subject).stream().sorted().forEach(this::lock);
            mapper.clearAttempts();
            if(mapper.subjectAttempts(subject)>=10 || mapper.ipAttempts(address)>=30) return new LoginResult(null,0,HttpStatus.TOO_MANY_REQUESTS);
            mapper.attempt(subject,address);
            var user=mapper.lookup(number);
            boolean valid=passwords.matches(password,user==null || user.passwordHash()==null ? DUMMY_HASH : user.passwordHash());
            if(user==null || user.disabled() || user.passwordHash()==null) return new LoginResult(null,0,HttpStatus.UNAUTHORIZED);
            OffsetDateTime now=OffsetDateTime.now(ZoneOffset.UTC);
            if(user.lockedUntil()!=null && user.lockedUntil().isAfter(now)) return new LoginResult(null,0,HttpStatus.TOO_MANY_REQUESTS);
            if(!valid){int failures=user.lockedUntil()!=null && !user.lockedUntil().isAfter(now) ? 1 : user.failedAttempts()+1;mapper.failures(user.id(),failures>=5?0:failures,failures>=5?now.plusMinutes(15):null);return new LoginResult(null,0,failures>=5?HttpStatus.TOO_MANY_REQUESTS:HttpStatus.UNAUTHORIZED);}
            mapper.failures(user.id(),0,null);return new LoginResult(user.id(),tokenVersions.currentVersion(user.id()),HttpStatus.OK);
        });
        if(result.status()!=HttpStatus.OK)throw new ResponseStatusException(result.status(),result.status()==HttpStatus.TOO_MANY_REQUESTS?"尝试过于频繁，请稍后再试":"手机号或密码错误");
        return new AuthenticatedUser(result.user(),result.version());
    }
    private void lock(String key){try{mapper.advisoryLock(ByteBuffer.wrap(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8))).getLong());}catch(NoSuchAlgorithmException ex){throw new IllegalStateException(ex);}}
    private ResponseStatusException forbidden(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"账号不可用");}
    public record AuthenticatedUser(long userId,long version) {}
    private record LoginResult(Long user,long version,HttpStatus status){}
}
