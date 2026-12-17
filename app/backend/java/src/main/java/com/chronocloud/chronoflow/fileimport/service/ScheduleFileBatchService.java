package com.chronocloud.chronoflow.fileimport.service;

import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.service.EventService;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * 批量保存：按 50 条一批提交事务，全部复用 {@link EventService#create} 的字段校验与
 * 重复规则规范化；失败条目记录 message 与 row_index，不中断整批。
 */
@Service
public class ScheduleFileBatchService {

    static final int BATCH_SIZE = 50;

    private final EventService events;
    private final TransactionTemplate transactions;

    public ScheduleFileBatchService(EventService events, org.springframework.transaction.PlatformTransactionManager manager) {
        this.events = events;
        this.transactions = new TransactionTemplate(manager);
    }

    public record BatchFailure(int row_index, String message) {}

    public Map<String, Object> batchCreate(long userId, List<EventRequest> items) {
        if (items == null || items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "没有可保存的日程");
        }
        if (items.size() > 1000) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "单次导入数量超过 1000 条上限");
        }
        List<Long> ids = new ArrayList<>();
        List<BatchFailure> failures = new ArrayList<>();
        for (int start = 0; start < items.size(); start += BATCH_SIZE) {
            final int batchStart = start;
            List<EventRequest> batch = items.subList(start, Math.min(start + BATCH_SIZE, items.size()));
            List<Long> created = transactions.execute(status -> {
                List<Long> result = new ArrayList<>();
                for (int i = 0; i < batch.size(); i++) {
                    try {
                        result.add(events.createInternal(userId, batch.get(i)));
                    } catch (org.springframework.web.server.ResponseStatusException exception) {
                        String message = exception.getReason() != null ? exception.getReason() : "校验失败";
                        failures.add(new BatchFailure(batchStart + i, message));
                    }
                }
                return result;
            });
            if (created != null) ids.addAll(created);
        }
        return Map.of(
                "created", ids.size(),
                "event_ids", ids,
                "failures", failures);
    }
}
