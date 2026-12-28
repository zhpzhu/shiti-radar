import {readFile, writeFile, rename, mkdir, unlink, stat, open} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createWatcher} from './src/watch.mjs';
import {collect} from './src/collect.mjs';
import {merge,analyze} from './src/model.mjs';
import {report} from './src/report.mjs';
import {render} from './src/render.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const local = path => resolve(root,path);
const dateString = time => new Date(time).toLocaleDateString('sv-SE');
const log = msg => console.log(new Date().toLocaleString('zh-CN',{hour12:false}),msg);
async function read(path) {
  try { return await readFile(local(path),'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function atomic(path, text) {
  const tmp = local(path + '.' + process.pid + '.tmp');
  try {
    await writeFile(tmp, text, {flag:'wx'});
    await rename(tmp, local(path));
  } finally { await unlink(tmp).catch(()=>{}); }
}

async function lock(path, expireMs) {
  // Exclusive file creation also protects Windows double-clicks racing each other.
  try {
    const f = await open(local(path), 'wx');
    await f.writeFile(String(process.pid));
    await f.close();
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const old = await stat(local(path));
    if (Date.now() - old.mtimeMs < expireMs) throw new Error('已有任务运行中，未重复启动。');
    await unlink(local(path));
    return lock(path,expireMs);
  }
  return async function unlock() {
    if (await read(path) === String(process.pid)) await unlink(local(path));
  };
}

export async function update(offline = false) {
  await mkdir(local('data'),{recursive:true});
  const unlock = await lock('data/update.lock',120000);
  try {
    const raw = await read('data/state.json');
    const old = raw === undefined ? null : JSON.parse(raw);
    if (offline && !old) throw new Error('本地无缓存，请先运行 update。');
    const state = offline ? old : merge(old,await collect());
    const view = analyze(state);
    const digest = report(view);
    const html = await render(view,digest);
    await mkdir(local('daily'),{recursive:true});
    await atomic('daily/' + dateString(view.now) + '.md', digest);
    await atomic('今日简报.md',digest);
    await atomic('index.html',html);
    if (!offline) await atomic('data/state.json',JSON.stringify(state));
    const count = source => view.items.filter(t=>t.source === source).length;
    log('V2EX ' + count('v2ex') + ' · Hacker News ' + count('hn') + ' · ' + view.topics.length + ' 个选题 · ' +
      (offline ? '离线生成' : !view.previous ? '初次采集' : '新增 ' + view.items.filter(i=>i.fresh).length));
    for (const warning of state.warnings) console.warn(warning);
    return view;
  } finally { await unlock(); }
}

const watcher = createWatcher({dir:local('data'),update,log});

async function main() {
  const [cmd = 'update',duration] = process.argv.slice(2);
  if (cmd === 'update' || cmd === 'build') return update(cmd === 'build');
  if (cmd === 'watch') {
    if (duration && (!Number.isInteger(+duration) || +duration < 1 || +duration > 168)) throw new Error('运行小时数必须在 1 到 168 之间。');
    return watcher.watch(Number(duration));
  }
  if (['stop','status','resume'].includes(cmd)) return watcher[cmd]();
  throw new Error('可用命令有 update、build、watch [小时]、resume、status、stop');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
