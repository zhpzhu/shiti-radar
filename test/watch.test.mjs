import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWatcher} from '../src/watch.mjs';

const hour = 3600000;

test('explicit resume after interruption retains end time and skips a duplicate fetch', async t => {
  const {dir,options,meta} = await sandbox(t);
  const child = spawnSync(process.execPath,['-e',''],{windowsHide:true});
  const token = child.pid + '-' + randomUUID();
  const start = options.now();
  await mkdir(join(dir,'watch.lock'));
  await writeFile(join(dir,'watch.lock',token),'');
  await writeFile(join(dir,'watch.json'),JSON.stringify({token,active:true,startedAt:start-hour,
    next:start+2*hour,until:start+4*hour,runs:1,failures:0}));
  const calls = [];
  const worker = createWatcher({...options,update:async () => {
    calls.push(options.now()-start);
    return options.update();
  }});
  await worker.resume();
  assert.deepEqual(calls,[3*hour]);
  assert.equal((await meta()).until,start+4*hour);
  assert.equal((await meta()).runs,2);
  await assert.rejects(worker.resume(),/没有可恢复/);
});

async function sandbox(t) {
  const dir = await mkdtemp(join(tmpdir(),'radar-watch-'));
  t.after(() => rm(dir,{force:true,recursive:true}));
  let time = Date.now();
  const messages = [];
  const options = {dir,now:() => time,log:s => messages.push(s),
    update:async () => ({now:time,warnings:[]}),wait:async () => { time += 3 * hour; }};
  return {dir,options,messages,advance:ms => {time += ms;},
    meta:async () => JSON.parse(await readFile(join(dir,'watch.json'),'utf8'))};
}

test('stop survives a worker status write during collection and only targets one session', async t => {
  const {options,messages,meta} = await sandbox(t);
  const client = createWatcher(options);
  const worker = createWatcher({...options,update:async () => {
    await client.status();
    await client.stop();
    await client.stop();
    await client.status();
    return options.update();
  },wait:async () => { throw new Error('must not wait after a stop'); }});
  await worker.watch();
  assert.ok(messages.some(s => s.includes('本轮采集中')));
  assert.ok(messages.some(s => s.includes('正在停止')));
  const previous = await meta();
  assert.equal(previous.active,false);
  assert.equal(previous.runs,1);
  await client.status();
  assert.match(messages.at(-1),/未检测到/);
  await client.watch(1);
  assert.notEqual((await meta()).token,previous.token);
  assert.equal((await meta()).runs,1);
});

test('a sleeping but live worker stays exclusive and accepts stop despite an old heartbeat', async t => {
  const {options,advance,messages,meta} = await sandbox(t);
  const client = createWatcher(options);
  const worker = createWatcher({...options,wait:async delay => {
    assert.ok(delay > 0 && delay <= 30000);
    advance(4*hour);
    await client.status();
    assert.match(messages.at(-1),/心跳延迟/);
    await assert.rejects(client.watch(1),/已有采集窗口/);
    await client.stop();
  }});
  await worker.watch(8);
  assert.equal((await meta()).runs,1);
});

test('simultaneous launches acquire exactly one lock, then clean up', async t => {
  const {dir,options,meta} = await sandbox(t);
  const gate = Promise.withResolvers();
  let runs = 0, rejected = 0;
  const worker = createWatcher({...options,update:async () => {
    if (++runs > 1) gate.resolve();
    await gate.promise;
    return options.update();
  }});
  const results = await Promise.allSettled(Array.from({length:5},async () => {
    try { await worker.watch(1); }
    catch (error) {
      if (++rejected === 4) gate.resolve();
      throw error;
    }
  }));
  assert.equal(runs,1);
  assert.equal(rejected,4);
  for (const result of results) if (result.status === 'rejected') assert.match(result.reason.message,/已有采集窗口/);
  assert.equal((await meta()).runs,1);
  assert.deepEqual(await readdir(dir),['watch.json']);
});

test('a dead process is not reported as running even if its heartbeat is fresh', async t => {
  const {dir,options,messages,meta} = await sandbox(t);
  const child = spawnSync(process.execPath,['-e',''],{windowsHide:true});
  assert.equal(child.status,0);
  const token = child.pid + '-' + randomUUID();
  await mkdir(join(dir,'watch.lock'));
  await writeFile(join(dir,'watch.lock',token),'');
  await writeFile(join(dir,'watch.json'),JSON.stringify({token,active:true,heartbeat:options.now()}));
  const worker = createWatcher(options);
  await worker.status();
  assert.match(messages.at(-1),/未检测到/);
  await worker.stop();
  assert.match(messages.at(-1),/未检测到/);
  await worker.watch(1);
  assert.equal((await meta()).runs,1);
});

test('watch starts immediately, retries in three hours, and respects the duration after sleep', async t => {
  const {options,advance,meta} = await sandbox(t);
  const start = options.now();
  const calls = [];
  const worker = createWatcher({...options,update:async () => {
    calls.push(options.now()-start);
    if (calls.length === 1) throw new Error('offline');
    return options.update();
  },wait:async delay => {
    assert.ok(delay <= 30000);
    if (options.now() === start) advance(3*hour-1000);
    else if (calls.length === 1) advance(delay);
    else advance(5*hour);
  }});
  await worker.watch(6);
  assert.deepEqual(calls,[0,3*hour]);
  const final = await meta();
  assert.equal(final.runs,1);
  assert.equal(final.failures,1);
  assert.equal(final.error,undefined);
  assert.equal(final.next,null);
  assert.equal(final.active,false);
});
