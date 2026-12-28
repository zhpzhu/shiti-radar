import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { demoHtml } from '../scripts/demo.mjs';

const html = await demoHtml();
const snapshot = html.match(/<script type="application\/json" id="snapshot">([^<]+)<\/script>/)[1];
const data = JSON.parse(snapshot);

test('两次离线构建结果相同，模拟两轮采集并展示多种选题线索', async () => {
  assert.equal(await demoHtml(), html);
  assert.match(html, /<strong>离线演示<\/strong>.*均为虚构/);
  assert.match(data.digest, /离线演示简报/);
  assert.equal(data.runs.length, 2);
  assert.ok(data.items.some(p => p.fresh));
  assert.ok(data.items.some(p => p.delta > 0));
  assert.ok(data.topics.some(t => t.cross && t.shows.length));
  assert.ok(data.topics.some(t => !t.cross));
  assert.ok(data.leads.length > 0);
});

test('示例仅使用内部编号，页面和导出的文本都没有原帖地址', () => {
  const ids = new Set(data.items.map(p => p.id));
  assert.ok(data.items.every(p => /^demo-\d+$/.test(p.id) && !('url' in p)));
  assert.ok(data.topics.every(t => [...t.asks, ...t.shows].every(id => ids.has(id))));
  assert.doesNotMatch(html, /https?:\/\/|ycombinator\.com|v2ex\.com|target="_blank"|href="(?!#)|\.url\b/);
  assert.doesNotMatch(html, /shiti\.workbench\.v1/);
});

test('脚本能渲染无跳转的示例，收藏和计划使用独立的浏览器记录', () => {
  // Only the document hooks used by the three views are needed for this offline smoke test.
  const nodes = new Map([['#snapshot', {textContent: snapshot}]]);
  const select = name => {
    if (!nodes.has(name)) nodes.set(name, {addEventListener() {}});
    return nodes.get(name);
  };
  const store = new Map();
  const handlers = {};
  const context = {
    document: {
      querySelector: select, querySelectorAll: () => [],
      addEventListener(name, callback) { handlers[name] = callback; }
    },
    window: { addEventListener(name, callback) { handlers[name] = callback; } },
    localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
    location: { hash: '#radar' }, scrollTo() {}
  };
  for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    runInNewContext(script, context);
  }
  assert.match(select('#main').innerHTML, /候选选题/);
  const id = data.topics[0].id;
  handlers.click({target: {closest: () => ({dataset: {act: 'save', id}})}});
  assert.deepEqual(JSON.parse(store.get('shiti.demo.v1')).saved, [id]);
  context.location.hash = '#library';
  handlers.hashchange();
  assert.match(select('#results').innerHTML, /data-act="frompost"/);
  assert.doesNotMatch(select('#results').innerHTML, /<a\b|href=|undefined/);
  context.location.hash = '#plan';
  handlers.hashchange();
  assert.match(select('#task-list').innerHTML, /建议本轮完成/);
  assert.match(select('#allocation').innerHTML, /可分配/);
});
