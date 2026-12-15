package com.chronocloud.chronoflow.common.pagination;

import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * Shared pagination for list endpoints that historically returned every row.
 *
 * <p>The response body stays a JSON array for backward compatibility with the
 * mobile client, which does not paginate. Callers detect truncation through the
 * {@code X-Total-Count} / {@code X-Has-More} response headers.</p>
 */
public final class Pagination {
    /** Default page size. Documented in the API contract and reported via X-Limit. */
    public static final int DEFAULT_LIMIT = 500;
    /** Hard upper bound for a single page. */
    public static final int MAX_LIMIT = 500;

    private Pagination() {}

    public static Page page(Integer limit, Integer offset) {
        return page(limit, offset, DEFAULT_LIMIT, MAX_LIMIT);
    }

    public static Page page(Integer limit, Integer offset, int defaultLimit, int maxLimit) {
        int size = limit == null ? defaultLimit : limit;
        int start = offset == null ? 0 : offset;
        if (size < 1 || size > maxLimit) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "分页数量必须在 1 到 " + maxLimit + " 之间");
        }
        if (start < 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "分页偏移量不能为负数");
        }
        return new Page(size, start);
    }

    public record Page(int limit, int offset) {
        public <T> PageResult<T> result(List<T> items, long total) {
            return new PageResult<>(items, limit, offset, total);
        }
    }

    public record PageResult<T>(List<T> items, int limit, int offset, long total) {
        public boolean hasMore() {
            return (long) offset + items.size() < total;
        }

        public HttpHeaders headers() {
            HttpHeaders headers = new HttpHeaders();
            headers.set("X-Total-Count", Long.toString(total));
            headers.set("X-Limit", Integer.toString(limit));
            headers.set("X-Offset", Integer.toString(offset));
            headers.set("X-Has-More", Boolean.toString(hasMore()));
            return headers;
        }
    }
}
