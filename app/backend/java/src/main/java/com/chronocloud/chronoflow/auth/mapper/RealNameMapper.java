package com.chronocloud.chronoflow.auth.mapper;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface RealNameMapper {
    @Select("SELECT id FROM users WHERE id=#{user} FOR UPDATE")
    Long lockUser(@Param("user") long user);
    @Select("SELECT certify_id,verified,updated_at FROM real_name_verifications WHERE user_id=#{user}")
    Verification verification(@Param("user") long user);
    @Select("SELECT EXISTS(SELECT 1 FROM real_name_verifications WHERE id_fingerprint=#{fingerprint} AND user_id<>#{user})")
    boolean usedByAnother(@Param("user") long user, @Param("fingerprint") String fingerprint);
    /**
     * Reserves a "starting" state (certify id NULL) before the external provider
     * is contacted, so concurrent starts do not both call the provider.
     */
    @Insert("INSERT INTO real_name_verifications(user_id,verified,updated_at) VALUES (#{user},false,now()) "
            + "ON CONFLICT (user_id) DO UPDATE SET certify_id=NULL, encrypted_name=NULL, encrypted_id_number=NULL, "
            + "id_fingerprint=NULL, verified=false, updated_at=now() WHERE real_name_verifications.verified=false")
    void beginPending(@Param("user") long user);
    @Delete("DELETE FROM real_name_verifications WHERE user_id=#{user} AND verified=false AND certify_id IS NULL")
    void abortPending(@Param("user") long user);
    @Insert("INSERT INTO real_name_verifications(user_id,certify_id,encrypted_name,encrypted_id_number,id_fingerprint,verified,updated_at) "
            + "VALUES (#{user},#{certifyId},#{encryptedName},#{encryptedId},#{fingerprint},false,now()) "
            + "ON CONFLICT (user_id) DO UPDATE SET certify_id=excluded.certify_id,encrypted_name=excluded.encrypted_name, "
            + "encrypted_id_number=excluded.encrypted_id_number,id_fingerprint=excluded.id_fingerprint,verified=false,updated_at=now() "
            + "WHERE real_name_verifications.verified=false")
    void savePending(@Param("user") long user, @Param("certifyId") String certifyId, @Param("encryptedName") String encryptedName,
                     @Param("encryptedId") String encryptedId, @Param("fingerprint") String fingerprint);
    @Update("UPDATE real_name_verifications SET verified=true,updated_at=now() WHERE user_id=#{user} AND certify_id=#{certifyId} AND verified=false")
    void markVerifiedIfPending(@Param("user") long user, @Param("certifyId") String certifyId);
    @Update("UPDATE real_name_verifications SET certify_id=NULL,encrypted_name=NULL,encrypted_id_number=NULL,id_fingerprint=NULL,updated_at=now() "
            + "WHERE user_id=#{user} AND certify_id=#{certifyId} AND verified=false")
    void clearFailedIfPending(@Param("user") long user, @Param("certifyId") String certifyId);
    /** Unconditional transition kept for direct mapper clients and tests. */
    @Update("UPDATE real_name_verifications SET verified=true,updated_at=now() WHERE user_id=#{user}")
    void markVerified(@Param("user") long user);
    record Verification(String certifyId, boolean verified, java.time.OffsetDateTime updatedAt) {}
}
