package com.chronocloud.chronoflow.web.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface SystemMapper {
    @Select("SELECT 1")
    Integer ping();
    @Select("SELECT COUNT(*) FROM users WHERE 1=0")
    Integer schemaCheck();
}
