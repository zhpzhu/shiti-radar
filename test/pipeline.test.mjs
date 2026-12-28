import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collect, getJson} from '../src/collect.mjs';
import {merge, analyze} from '../src/model.mjs';
import {render} from '../src/render.mjs';
import {report} from '../src/report.mjs';
import {Script} from 'node:vm';

const now = Date.parse('2026-03-01T00:00:00Z');
const story = (id,title,kind='ask') => ({
  id:'hn:'+id,title,kind,createdAt:new Date(now).toISOString(),comments:2
});
const batch = (list,step=0) => ({
  now:now+step*1000,v2ex:{items:[],warnings:[]},hn:{items:list,warnings:[]}
});

test('unmapped explicit questions are discoverable and never include product showcases',()=>{
  const view=analyze(merge(null,batch([
    story(1,'有没有软件能快速找到车库出口'),
    story(2,'Ask HN: alternative to an old app?'),
    story(3,'How do you convert month names?'),
    story(4,'Unused credits. Looking for a tool to plan the week'),
    story(5,'Need a tool to pick an app?','show'),
    story(6,'Some random discussion')
  ])));
  assert.deepEqual(view.leads,[{id:'hn:1',label:'找工具'},{id:'hn:2',label:'找替代'},{id:'hn:3',label:'找方法'}]);
  assert.match(report(view),/车库出口/);
  assert.deepEqual(view.topics.map(t=>t.id),['quota']);
});

test('history has one baseline and bounded per-scan counts, even when a source repeats an item',()=>{
  const record=story(1,'Test');
  let state=merge(null,batch([record,record]));
  assert.equal(state.runs[0].added,null);
  assert.equal(state.reads.hn.count,1);
  state=merge(state,batch([{...record,comments:7},story(2,'Another title')],1));
  assert.deepEqual(state.runs[1],{now:now+1000,total:2,added:1,rising:1,partial:true});
  for(let i=2;i<=70;i++)state=merge(state,batch([record],i));
  assert.equal(state.runs.length,60);
  assert.equal(state.runs.at(-1).now,now+70000);
});

test('source titles cannot break out of embedded snapshot, and both application scripts parse',async()=>{
  const title='</script><script>bad()</script><img src=x> & 123';
  const view=analyze(merge(null,batch([story(1,title)])));
  const text=await render(view);
  assert(!text.includes(title));
  assert(!text.includes('@@app@@'));
  assert(!text.includes('<script src='));
  const scripts=[...text.matchAll(/<script[^>]*>([\s\S]+?)<\/script>/g)].map(match=>match[1]);
  assert.equal(scripts.length,3);
  const embedded=JSON.parse(scripts.shift());
  assert.equal(embedded.items[0].title,title);
  assert.equal(embedded.digest,report(view));
  for(const script of scripts)new Script(script);
});

test('all requests offline cause an explicit failure with no cache mutation',async()=>{
  const original=merge(null,batch([story(1,'A title')]));
  const before=structuredClone(original);
  const data=await collect(now+1000,async()=>{throw new Error('Offline')});
  assert.throws(()=>merge(original,data),/全部采集失败/);
  assert.deepEqual(original,before);
  await assert.rejects(getJson('https://example.org/'),/不支持/);
  await assert.rejects(getJson('http://hn.algolia.com/'),/不支持/);
});
