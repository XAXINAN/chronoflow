package com.chronocloud.chronoflow.org.service;

import java.util.List;
import java.util.Map;

/** 群组系统推送的传输边界，便于业务测试与上游供应商替换。 */
public interface GroupPushTransport {
    record Message(String token, Map<String, Object> data) {}

    /** 发送一批推送；返回供应商明确判定已失效的 token，由调用方清理。 */
    List<String> send(List<Message> messages);
}
