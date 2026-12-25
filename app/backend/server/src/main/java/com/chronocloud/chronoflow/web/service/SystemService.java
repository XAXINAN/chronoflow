package com.chronocloud.chronoflow.web.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import com.chronocloud.chronoflow.web.mapper.SystemMapper;
import com.chronocloud.chronoflow.web.model.SystemResponses.PostgresqlStatus;
import com.chronocloud.chronoflow.web.model.SystemResponses.ReadinessResponse;
import org.springframework.stereotype.Service;

@Service
public class SystemService {
    private final SystemMapper systemMapper;
    public SystemService(SystemMapper systemMapper) { this.systemMapper=systemMapper; }

    public ReadinessResponse ready() {
        try {
            Integer one=systemMapper.ping();
            if (one==null || one!=1) throw new IllegalStateException("database ping failed");
            if (systemMapper.schemaCheck()==null) throw new IllegalStateException("database schema unavailable");
            return new ReadinessResponse("ok", new PostgresqlStatus(true));
        } catch (ApiException exception) { throw exception; }
        catch (Exception exception) { throw ApiException.serviceUnavailable("database or schema unavailable"); }
    }
}
