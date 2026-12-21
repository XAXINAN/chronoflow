/**
 * 请求代次守卫：只允许「最新一次」请求写入状态。
 *
 * 列表/详情/分页场景里，较早发出的请求可能晚于较新的请求返回。
 * 控制器在每次发请求前调用 `begin()`，响应回来时用 `isCurrent(ticket)`
 * 判断是否仍是最新代次；切换上下文或卸载时调用 `invalidate()` 让在途响应失效。
 *
 * 纯 TypeScript 类，不依赖 React，可直接在 Node 测试中验证。
 */
export class RequestGate {
  private generation = 0;

  /** 开始一次新请求，返回其代次票据。 */
  begin(): number {
    this.generation += 1;
    return this.generation;
  }

  /** 该票据是否仍代表最新一次请求。 */
  isCurrent(ticket: number): boolean {
    return ticket === this.generation;
  }

  /** 使所有在途请求失效（不会产生新请求）。 */
  invalidate(): void {
    this.generation += 1;
  }
}
