// 批量完成待办的反馈（第 29 项）。
//
// 必须能区分：已完成 / 已不存在(404) / 未处理(网络或权限) / 列表刷新失败，
// 并给出明确、不误导的文案与选择状态。
import assert from 'node:assert/strict';
import { summarizeBulkComplete } from '../src/features/todos/bulkComplete.ts';

// 全部成功且列表刷新成功：明确告知完成，退出选择模式。
{
  const report = summarizeBulkComplete({ attempted: 3, completed: [1, 2, 3], gone: [], failed: [], refreshed: true });
  assert.equal(report.title, '已标记完成');
  assert.match(report.message, /3 条/);
  assert.equal(report.keepSelection, false);
  assert.equal(report.closeSelection, true);
}

// 部分失败：保留失败项选中，提示未处理数量，不能声称全部完成。
{
  const report = summarizeBulkComplete({ attempted: 4, completed: [1, 2], gone: [], failed: [3, 4], refreshed: true });
  assert.match(report.message, /已完成 2 条/);
  assert.match(report.message, /2 条未处理/);
  assert.match(report.message, /重试/);
  assert.equal(report.keepSelection, true);
  assert.equal(report.closeSelection, false);
}

// 404 已不存在：单独说明，不算成功也不要求重试。
{
  const report = summarizeBulkComplete({ attempted: 2, completed: [1], gone: [2], failed: [], refreshed: true });
  assert.match(report.message, /已不存在/);
  assert.doesNotMatch(report.message, /未处理/);
  assert.equal(report.keepSelection, false);
  assert.equal(report.closeSelection, true, '目标都已终结时可以退出选择模式');
}

// 列表刷新失败：即使请求都成功，也必须提示列表可能不是最新。
{
  const report = summarizeBulkComplete({ attempted: 2, completed: [1, 2], gone: [], failed: [], refreshed: false });
  assert.match(report.message, /暂未刷新/);
  assert.equal(report.closeSelection, false, '刷新失败时保留选择状态，等待用户确认');
}

// 刷新失败 + 部分失败：三种信息都要出现。
{
  const report = summarizeBulkComplete({ attempted: 3, completed: [1], gone: [2], failed: [3], refreshed: false });
  assert.match(report.message, /已完成 1 条/);
  assert.match(report.message, /已不存在/);
  assert.match(report.message, /未处理/);
  assert.match(report.message, /暂未刷新/);
  assert.equal(report.keepSelection, true);
}

// 空选择不产生误导性文案（1 条也没有时不应说"已完成 0 条"以外的成功话术）。
{
  const report = summarizeBulkComplete({ attempted: 0, completed: [], gone: [], failed: [], refreshed: true });
  assert.match(report.message, /0 条/);
}

console.log('bulk complete tests passed');
