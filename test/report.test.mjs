import test from 'node:test';
import assert from 'node:assert/strict';
import { report } from '../src/report.mjs';

const now = new Date(2026, 0, 10, 15, 30).getTime();
const previous = now - 3600000;
function post(n, overrides = {}) {
  return {
    id: 'hn:' + n, source: 'hn', kind: 'ask', title: '问题 ' + n,
    createdAt: new Date(previous).toISOString(), comments: n, fresh: true, delta: 0,
    url: 'https://news.ycombinator.com/item?id=' + n, ...overrides,
  };
}
function topic(n, overrides = {}) {
  return {
    id: String(n), title: '方向 ' + n, score: 80 - n, category: '示范',
    pitch: '假设内容 ' + n, limit: '限制 ' + n, test: '实验 ' + n,
    pass: '门槛 ' + n, risk: '风险点 ' + n, asks: ['hn:' + n], shows: [], ...overrides,
  };
}
const snapshot = { now, previous: null, items: [], topics: [], warnings: [] };

test('first run gives a local-time baseline, evidence, three experiments and a shortlist', () => {
  const product = post(5, {
    id: 'v2ex:5', kind: 'show', title: '产品示例', source: 'v2ex', url: 'https://www.v2ex.com/t/5',
  });
  const text = report({
    ...snapshot, items: [post(1), post(2), post(3), post(4), product],
    topics: [topic(1, { shows: ['v2ex:5'] }), topic(2), topic(3), topic(4)],
  });
  assert.match(text, /2026-01-10 15:30.*近 14 天.*V2EX 1 条，Hacker News 4 条/);
  assert.match(text, /首次采集.*基线/);
  assert.doesNotMatch(text, /首次采到|今日新增|上次成功/);
  assert.match(text, /阅读顺序.*市场需求/);
  assert.ok(text.includes('[问题 1](https://news.ycombinator.com/item?id=1)'));
  assert.ok(text.includes('[产品示例](https://www.v2ex.com/t/5)'));
  assert.equal(text.match(/^### /gm).length, 3);
  for (const label of ['假设内容', '限制', '实验', '门槛', '风险点']) {
    assert.ok(text.includes(label + ' 3'));
    assert.ok(!text.includes(label + ' 4'));
  }
  assert.match(text, /其他候选\s+- .*方向 4.*问题 4/);
});

test('subsequent runs separate first sightings from comment increases, ranking each', () => {
  const items = [
    post(1), post(2, { delta: 10 }), post(3, { fresh: false, delta: 3 }),
    post(4, { fresh: false, delta: 1 }), post(5, { fresh: false, delta: -1 }),
  ];
  const text = report({ ...snapshot, previous, items, topics: [topic(1)] });
  assert.match(text, /14:30.*首次采到 2 条帖子.*2 条旧帖/);
  assert.match(text, /问题 1.*\n- .*问题 2/);
  assert.match(text, /问题 3.*增加 3 条.*\n- .*问题 4.*增加 1 条/);
  assert.doesNotMatch(text, /问题 5|增加 10 条/);
});

test('only the exact source, ID and canonical URL combination can form a link', () => {
  const urls = [
    'javascript:alert(1)', 'https://news.ycombinator.com/item?id=21',
    'https://news.ycombinator.com.evil.example/item?id=1', 'https://www.v2ex.com/t/1',
    'https://news.ycombinator.com/item?id=1#foo', 'https://news.ycombinator.com/item?id=1\n',
  ];
  for (const url of urls) {
    const text = report({ ...snapshot, previous, items: [post(1, { url })] });
    assert.ok(text.includes('问题 1'));
    assert.ok(!text.includes(']('));
  }
  const text = report({ ...snapshot, previous, items: [post(1, { source: 'v2ex' })] });
  assert.ok(!text.includes(']('));
});

test('treats titles and warnings as literal text, with no injected links or headings', () => {
  const title = 'x](https://evil.example)\n# forged <script> ![logo](x) & **bold**';
  const text = report({ ...snapshot, previous, items: [post(3, { title })], warnings: ['# injected\n# next'] });
  assert.equal(text.match(/\]\(/g).length, 1);
  assert.ok(text.includes('&lt;script&gt;'));
  assert.doesNotMatch(text, /https:\/\/evil|\n# forged|!\[logo\]|\*\*bold\*\*|^- # injected|\n# next/m);
});

test('empty runs retain collection warnings and avoid fake recommendations', () => {
  const text = report({ ...snapshot, warnings: ['数据源暂不可用'] });
  assert.match(text, /数据源暂不可用/);
  assert.match(text, /没有匹配/);
  assert.doesNotMatch(text, /优先验证/);
});
