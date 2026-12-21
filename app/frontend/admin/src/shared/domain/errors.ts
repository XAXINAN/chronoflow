/** 把未知异常整理成可直接展示的错误文案。 */
export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}
