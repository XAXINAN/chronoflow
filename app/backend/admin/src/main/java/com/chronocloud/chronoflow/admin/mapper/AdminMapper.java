package com.chronocloud.chronoflow.admin.mapper;

import com.chronocloud.chronoflow.admin.model.AdminLoginRow;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AdminMapper {
    @Select("SELECT id,username,password_hash,role,disabled FROM admin_accounts WHERE username=#{username} FOR UPDATE")
    List<AdminLoginRow> loginRows(@Param("username") String username);
    @Select("SELECT COUNT(*) FROM verification_sends WHERE subject_key=#{subject} AND sent_at>=now()-interval '15 minutes'")
    int subjectAttempts(@Param("subject") String subject);
    @Select("SELECT COUNT(*) FROM verification_sends WHERE ip_key=#{ip} AND sent_at>=now()-interval '15 minutes'")
    int ipAttempts(@Param("ip") String ip);
    @Insert("INSERT INTO verification_sends(subject_key,ip_key,sent_at) VALUES (#{subject},#{ip},now())")
    void recordAttempt(@Param("subject") String subject, @Param("ip") String ip);
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
}
