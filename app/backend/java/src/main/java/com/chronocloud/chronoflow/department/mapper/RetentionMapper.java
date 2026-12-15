package com.chronocloud.chronoflow.department.mapper;

import java.time.OffsetDateTime;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/**
 * 组织履职记录、平台审计的到期清理（第 57 项保留策略的最后一个环节）。
 *
 * <p>每次只删除一批到期记录，由服务层循环直到没有剩余，避免长事务与一次性大量删除。
 * 条件严格小于 cutoff：创建时间恰好等于保留期边界的记录不会被删除。
 */
@Mapper
public interface RetentionMapper {
    @Delete("DELETE FROM organization_feedback WHERE id IN "
            + "(SELECT id FROM organization_feedback WHERE created_at < #{cutoff} ORDER BY id LIMIT #{batch})")
    int deleteFeedbackBefore(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    @Select("SELECT public.purge_department_audits_batch(#{cutoff}, #{batch})")
    int deleteAuditsBefore(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    @Select("SELECT public.purge_platform_audits_batch(#{cutoff}, #{batch})")
    int deletePlatformAuditsBefore(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);
}
