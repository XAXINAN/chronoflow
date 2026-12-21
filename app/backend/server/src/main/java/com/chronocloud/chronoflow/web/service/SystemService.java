package com.chronocloud.chronoflow.web.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import com.chronocloud.chronoflow.web.mapper.SystemMapper;
import com.chronocloud.chronoflow.web.model.SystemResponses.PostgresqlStatus;
import com.chronocloud.chronoflow.web.model.SystemResponses.ReadinessResponse;
import org.springframework.stereotype.Service;

@Service
public class SystemService {
    private final SystemMapper systemMapper;
    private final ObjectMapper mapper;
    public SystemService(SystemMapper systemMapper, ObjectMapper mapper) { this.systemMapper=systemMapper; this.mapper=mapper; }

    public ReadinessResponse ready() {
        try {
            Integer one=systemMapper.ping();
            if (one==null || one!=1) throw new IllegalStateException("database ping failed");
            if (systemMapper.schemaCheck()==null) throw new IllegalStateException("database schema unavailable");
            return new ReadinessResponse("ok", new PostgresqlStatus(true));
        } catch (ApiException exception) { throw exception; }
        catch (Exception exception) { throw ApiException.serviceUnavailable("database or schema unavailable"); }
    }
    public Object appVersion(String platform) {
        if (!"android".equals(platform)) throw ApiException.notFound("该平台暂无安装包");
        try (InputStream stream=getClass().getResourceAsStream("/app_version.json")) {
            if(stream==null) throw new IllegalStateException("app_version.json is missing");
            return mapper.readValue(stream,Object.class);
        } catch (Exception exception) { throw ApiException.internalError("应用版本信息暂不可用"); }
    }
}
