package com.chronocloud.chronoflow.web.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.Map;
import org.springframework.http.HttpStatus;
import com.chronocloud.chronoflow.web.mapper.SystemMapper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SystemService {
    private final SystemMapper systemMapper;
    private final ObjectMapper mapper;
    public SystemService(SystemMapper systemMapper, ObjectMapper mapper) { this.systemMapper=systemMapper; this.mapper=mapper; }

    public Map<String,Object> ready() {
        try {
            Integer one=systemMapper.ping();
            if (one==null || one!=1) throw new IllegalStateException("database ping failed");
            if (systemMapper.schemaCheck()==null) throw new IllegalStateException("database schema unavailable");
            return Map.of("status","ok","postgresql",Map.of("ok",true));
        } catch (ResponseStatusException exception) { throw exception; }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"database or schema unavailable"); }
    }
    public Object appVersion(String platform) {
        if (!"android".equals(platform)) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"该平台暂无安装包");
        try (InputStream stream=getClass().getResourceAsStream("/app_version.json")) {
            if(stream==null) throw new IllegalStateException("app_version.json is missing");
            return mapper.readValue(stream,Object.class);
        } catch (Exception exception) { throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,"应用版本信息暂不可用"); }
    }
}
