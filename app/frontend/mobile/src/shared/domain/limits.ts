/**
 * 与后端一致的输入上限。
 *
 * Java `EventRequest.notes` 使用 `@Size(max = 4000)`（按字符计），
 * 客户端用同样的数字限制输入，避免用户提交后才收到 422。
 */
export const EVENT_NOTES_MAX_LENGTH = 4000;

/** 与 Java 待办服务标题上限保持一致。 */
export const TODO_TITLE_MAX_LENGTH = 300;
