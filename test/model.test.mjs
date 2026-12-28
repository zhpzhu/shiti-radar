import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, merge } from '../src/model.mjs';

const day = 86_400_000;
const now = Date.UTC(2026, 3, 1);
const at = time => new Date(time).toISOString();
const post = (id, fields = {}) => ({
  id, createdAt: at(now), kind: 'ask', title: '如何管理剩余额度？', comments: 1, ...fields,
});
function batch(time, v2ex = [], hn = []) {
  return { now: time, v2ex: { items: v2ex, warnings: [] }, hn: { items: hn, warnings: [] } };
}
const find = (state, id) => state.items.find(t => t.id === id);
const quota = state => analyze(state).topics.find(t => t.id === 'quota');

test('首轮建立基线，后续按来源与编号去重，只标记本轮新帖和增加的评论', () => {
  const first = merge(null, batch(now, [post('v2ex:1')], [post('hn:1', { comments: 8 })]));
  assert.equal(first.previous, null);
  assert.ok(first.items.every(t => !t.fresh && t.delta === 0));
  const next = merge(first, batch(now + day,
    [post('v2ex:1', { comments: 3 }), post('v2ex:1', { comments: 3 })],
    [post('hn:1', { comments: 6 }), post('hn:2', { createdAt: at(now + day), comments: 9 })]));
  assert.equal(next.previous, now);
  assert.equal(next.items.length, 3);
  assert.equal(next.items[0].id, 'hn:2');
  assert.deepEqual(next.items.filter(t => t.fresh).map(t => t.id), ['hn:2']);
  assert.equal(find(next, 'hn:2').delta, 0);
  assert.equal(find(next, 'v2ex:1').delta, 2);
  assert.equal(find(next, 'hn:1').delta, 0);
  assert.equal(find(first, 'v2ex:1').comments, 1);
  const third = merge(next, batch(now + 2 * day, [post('v2ex:5')]));
  assert.equal(find(third, 'hn:2').fresh, false);
  assert.equal(find(third, 'v2ex:1').delta, 0);
});

test('14 天窗口含边界，重读旧帖不能续期，超过时钟容差的未来记录不计入', () => {
  const edge = post('hn:1', { createdAt: at(now - 14 * day) });
  const first = merge(null, batch(now, [], [
    edge, post('hn:2', { createdAt: at(now - 14 * day - 1) }),
    post('hn:3', { createdAt: at(now + 3_600_001) }), post('hn:4', { createdAt: 'invalid' }),
  ]));
  assert.deepEqual(first.items.map(t => t.id), ['hn:1']);
  const next = merge(first, batch(now + 1, [post('v2ex:1')], [edge]));
  assert.deepEqual(next.items.map(t => t.id), ['v2ex:1']);
  assert.equal(next.reads.hn.count, 0);
});

test('部分失败保留可用记录和上次成功时间，全部失败、缓存版本不兼容或时钟回拨时报错', () => {
  const first = merge(null, batch(now, [post('v2ex:1')], [post('hn:2')]));
  const partial = batch(now + day, [], [post('hn:3')]);
  partial.v2ex.warnings.push('V2EX HTTP 429');
  const next = merge(first, partial);
  assert.equal(next.items.length, 3);
  assert.deepEqual(next.reads.v2ex, { count: 0, asOf: now });
  assert.deepEqual(next.reads.hn, { count: 1, asOf: now + day });
  assert.ok(next.warnings.some(w => w.includes('429')));
  assert.throws(() => merge(next, batch(now + 2 * day)), /全部采集失败/);
  assert.throws(() => merge({ ...first, version: 2 }, partial), /缓存/);
  assert.throws(() => merge(next, batch(now)), /时间/);
});

test('来源决定链接，排除无效编号与类型，不保存正文和用户，分类线索在缓存中保留', () => {
  const state = merge(null, batch(now, [
    post('v2ex:23', {
      kind: 'other', title: '  试制设想  ', body: '试试家用 PCB 制造', author: 'someone',
      url: 'https://example.invalid/', comments: -1,
    }),
    post('hn:99'), post('v2ex:00'), post('v2ex:1:2'), post('v2ex:2', { kind: 'spam' }),
    post('v2ex:4', { title: '  ' }),
  ], [post('hn:42', { url: 'javascript:alert(1)' })]));
  assert.equal(state.items.length, 2);
  const item = find(state, 'v2ex:23');
  assert.equal(item.title, '试制设想');
  assert.equal(item.comments, 0);
  assert.equal(item.url, 'https://www.v2ex.com/t/23');
  assert.equal(find(state, 'hn:42').url, 'https://news.ycombinator.com/item?id=42');
  assert.ok(!('body' in item) && !('author' in item));
  const cached = merge(state, batch(now + day, [], [post('hn:43')]));
  const report = analyze(cached);
  assert.deepEqual(report.topics.find(t => t.id === 'hardware').asks, ['v2ex:23']);
  assert.ok(report.items.every(t => !('hints' in t) && !('body' in t)));
  assert.ok(report.topics.every(t => !('ask' in t) && !('show' in t) && !('body' in t)));
});

test('纯展示不触发选题，展示不计入跨社区、讨论回复或近期讨论', () => {
  const show = post('hn:9', { kind: 'show', title: 'Token budget tracker', comments: 800 });
  assert.deepEqual(analyze(merge(null, batch(now, [], [show]))).topics, []);
  const older = post('v2ex:1', { createdAt: at(now - 3 * day - 1), comments: 0 });
  const topic = quota(merge(null, batch(now, [older], [show])));
  assert.deepEqual(topic.asks, ['v2ex:1']);
  assert.deepEqual(topic.shows, ['hn:9']);
  assert.equal(topic.cross, false);
  assert.equal(topic.recent, 0);
  assert.equal(topic.score, 20);
});

test('两社区均出现讨论才计跨社区分，恰好 72 小时仍算近期，回复再多只计一条讨论', () => {
  const state = merge(null, batch(now,
    [post('v2ex:1', { createdAt: at(now - 3 * day), comments: 1000 })],
    [post('hn:2', { title: 'Unused credits', createdAt: at(now - 4 * day), comments: 0 })]));
  const topic = quota(state);
  assert.equal(topic.cross, true);
  assert.equal(topic.recent, 1);
  assert.equal(topic.score, 20 + 20 + 5 + 5);
});

test('评分各项封顶合计不超过 100，按分数降序排列', () => {
  const state = merge(null, batch(now,
    [post('v2ex:1'), post('v2ex:2', { title: '产品怎么推广' })],
    [...Array.from({ length: 8 }, (_, i) => post('hn:' + (i + 1), { title: 'Leftover tokens' })),
      ...[9, 10].map(id => post('hn:' + id, { kind: 'show', title: 'Token cost' }))]));
  const { topics } = analyze(state);
  assert.deepEqual(topics.map(t => t.id), ['quota', 'launch']);
  assert.deepEqual(topics[0].parts.map(([, points]) => points), [40, 20, 15, 15, 10]);
  assert.equal(topics[0].score, 100);
  assert.equal(topics[0].recent, 9);
});

test('容量超过 3000 时仅保留最新的 3000 条并提示', () => {
  const posts = Array.from({ length: 3001 }, (_, i) => post('hn:' + (i + 1), { createdAt: at(now - i) }));
  const state = merge(null, batch(now, [], posts));
  assert.equal(state.items.length, 3000);
  assert.equal(state.items.at(-1).id, 'hn:3000');
  assert.ok(state.warnings.some(message => message.includes('3000')));
});
