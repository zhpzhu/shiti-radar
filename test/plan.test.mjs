import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import plan from '../src/plan.js';

const { solve } = plan;
const task = (id, cost, value, done = false) => ({ id, title: id, cost, value, done });

test('普通浏览器脚本与 CommonJS 提供同一个接口', () => {
  const context = {};
  runInNewContext(readFileSync(new URL('../src/plan.js', import.meta.url), 'utf8'), context);
  assert.equal(context.RadarPlan.solve([task('a', 100, 3)], 100, 0).value, 3);
  assert.equal(globalThis.RadarPlan, plan);
});

test('在剩余额度中扣除预留，选择组合最优解，跳过已完成项并保持输入不变', () => {
  const tasks = Object.freeze([
    task('a', 28, 5), task('b', 25, 4), task('done', 1, 5, true), task('c', 25, 4),
  ].map(Object.freeze));
  assert.deepEqual(solve(tasks, 70, 20), { ids: ['b', 'c'], value: 8, cost: 50, capacity: 50 });
});

test('效用相同期望更少用量，完全同分优先原列表中较早的组合', () => {
  assert.deepEqual(solve([task('a', 5, 2), task('b', 4, 2)], 5, 0).ids, ['b']);
  const tasks = [task('z', 3, 2), task('a', 5, 4), task('b', 2, 2)];
  assert.deepEqual(solve(tasks, 5, 0).ids, ['z', 'b']);
  assert.deepEqual(solve(tasks, 100, 0).ids, ['z', 'a', 'b']);
});

test('零预算、预留过多、没有可选任务时返回空计划', () => {
  const empty = { ids: [], value: 0, cost: 0 };
  for (const reserve of [25, 100]) {
    assert.deepEqual(solve([task('a', 1, 2)], 25, reserve), { ...empty, capacity: 0 });
  }
  for (const tasks of [[], [task('a', 51, 4)], [task('d', 2, 5, true)]]) {
    assert.deepEqual(solve(tasks, 50, 0), { ...empty, capacity: 50 });
  }
});

test('拒绝重复或缺失字段、非法数值及非数组输入', () => {
  const a = task('a', 1, 1);
  assert.throws(() => solve(null, 0, 0), TypeError);
  assert.throws(() => solve([a, a], 100, 0), /id/);
  for (const invalid of [null, {}, { ...a, id: ' ' }, { ...a, title: 7 }, { ...a, done: 1 }]) {
    assert.throws(() => solve([invalid], 100, 0), TypeError);
  }
  for (const val of [-1, 0.5, 101, NaN, Infinity, '5']) {
    assert.throws(() => solve([], val, 0), RangeError);
    assert.throws(() => solve([], 0, val), RangeError);
  }
  for (const invalid of [task('a', 0, 3), task('a', 101, 3), task('a', 2, 6), task('a', 2, 1.5)]) {
    assert.throws(() => solve([invalid], 0, 0), RangeError);
  }
});
