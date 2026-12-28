(() => {
'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const data = JSON.parse($('#snapshot').textContent);
const posts = new Map(data.items.map(i => [i.id, i]));
const leads = new Map(data.leads.map(l => [l.id,l.label]));
const topic = id => data.topics.find(t => t.id === id);
const main = $('#main'), dialog = $('#dialog');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md = s => String(s).replace(/[\r\n]+/g,' ').replace(/[\\`*_<>{}[\]()#!|~]/g,'\\$&');
const two = n => String(n).padStart(2,'0');
function date(value, full = false) {
  const d = new Date(value);
  return two(d.getMonth()+1)+'/'+two(d.getDate())+(full ? ' '+two(d.getHours())+':'+two(d.getMinutes()) : '');
}
const paths = {
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.83c-.8.3-1 1-1 2M12 17h.01',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  open:'M8 16 19 5M9 5h10v10M5 6v13h13', next:'M4 12h16m-6-6 6 6-6 6',
  save:'M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z',
  gauge:'M3 17a10 10 0 1 1 18 0ZM12 14l5-6M6 12h1M12 6v1M7 8l1 1',
  rocket:'M14 5c2-2 5-2 7-2 0 3 0 5-2 7l-6 6-5-5ZM9 10H3l5-5h6M14 15v6l5-5v-6M7 15c-3 0-4 6-4 6s6-1 6-4M16 8h.01',
  folder:'M3 19V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1M3 10h18',
  diff:'M12 3v18M2 8h7M5.5 4.5v7M15 16h7',
  filter:'M3 4h18l-7 9v6l-4 2v-8Z',
  cpu:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  pulse:'M2 12h5l3-9 4 18 3-9h5',
  layers:'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  message:'M4 4h16a1 1 0 0 1 1 1v13H9l-6 4V5a1 1 0 0 1 1-1M7 9h10M7 13h6',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  close:'M5 5l14 14M5 19 19 5', plus:'M4 12h16M12 4v16', check:'M4 12l5 5L20 6',
  edit:'M4 21l1-5L17 4l4 4-12 12ZM14 7l4 4', trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7Z', cross:'M8 8H6a4 4 0 0 0 0 8h3M16 8h2a4 4 0 0 1 0 8h-3M8 12h8'
};
function icon(name, size = 18, fill = false) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor" fill="${fill?'currentColor':'none'}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
const act = (action,id='') => `data-act="${action}" data-id="${esc(id)}"`;
const ib = (action,id,what,name,filled=false) => `<button ${act(action,id)} title="${what}" aria-label="${what}" class="icon ${filled?'filled':''}">${icon(name,19,filled)}</button>`;
const btn = (action,text,cls='',id='') => `<button class="button ${cls}" ${act(action,id)}>${text}</button>`;
const examples = [
  ['给最常用的功能补一条回归测试',12,5],
  ['用一条真实工作流检查新手说明',8,4],
  ['复现最近一次失败，写下修复步骤',18,5],
  ['做一版可点击的选题原型',28,4],
  ['核对三条原帖，记录反对这个选题的证据',9,4],
  ['为下一个版本拟定发布清单',10,2]
].map(([title,cost,value],n) => ({id:'eg'+n,title,cost,value,done:false}));
const key = 'shiti.workbench.v1';
let profile = {saved:[], tasks:examples, remaining:30, reserve:15, keywords:[]};
let segment='all', query='', origin='', kind='', sort='new', page=0, timer;
let undo, storageOK=true;
function validate(p) {
  if (!p || !Array.isArray(p.tasks) || p.tasks.length > 200 || p.tasks.some(t=>!t?.title?.trim() || t.title.length>160 || !/^[\w-]{1,70}$/.test(t.id)) ||
      !Array.isArray(p.saved) || !p.saved.every(s=>typeof s==='string' && /^[a-z-]{1,40}$/.test(s)) ||
      !Array.isArray(p.keywords) || p.keywords.length>12 || !p.keywords.every(w=>typeof w==='string' && w.trim() && w.length<=40)) throw Error();
  RadarPlan.solve(p.tasks,p.remaining,p.reserve);
  return p;
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(profile)); storageOK=true; }
  catch { storageOK=false; }
  $('#storage').textContent=storageOK ? '偏好与任务保存在当前浏览器' : '仅本次有效，请在帮助中备份';
}
try {
  const p = localStorage.getItem(key);
  if (p) profile=validate(JSON.parse(p));
} catch { storageOK=false; }
$('#storage').textContent=storageOK ? '偏好与任务保存在当前浏览器' : '未恢复本地记录，请检查浏览器存储';
function notify(text,canUndo=false) {
  clearTimeout(timer);
  $('#toast').innerHTML=esc(text)+(canUndo ? '<button data-act="undo">撤销</button>' : '');
  $('#toast').classList.add('visible');
  timer=setTimeout(()=>$('#toast').classList.remove('visible'),4500);
}
function download(name,content) {
  const el=document.createElement('a');
  el.href=URL.createObjectURL(new Blob([content],{type:name.endsWith('.json')?'application/json':'text/markdown;charset=utf-8'}));
  el.download=name;
  el.click();
  setTimeout(()=>URL.revokeObjectURL(el.href),5000);
}
const saved = t=>profile.saved.includes(t.id);
const bookmark = t=>ib('save',t.id,saved(t)?'取消收藏':'收藏选题','save',saved(t));
function showModal(title,content,wide=false) {
  dialog.className=wide?'wide':'';
  dialog.innerHTML=`<div class="modal-top"><h2 id="dialog-title">${esc(title)}</h2>${ib('close','','关闭','close')}</div>${content}`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function radarArt() {
  const dots=[[64,-39,5],[-52,-72,3],[16,87,4],[103,49,2],[-65,28,4],[-106,78,2],[8,-32,2]];
  return `<svg class="radar" viewBox="-168 -132 336 264" aria-hidden="true">
    <defs><linearGradient id="sweep" x1=".1" x2=".91" y1=".8" y2=".6"><stop stop-color="#aaf897" stop-opacity="0"/><stop offset="1" stop-color="#91f697" stop-opacity=".31"/></linearGradient></defs>
    <g stroke="#b1efcd" opacity=".24" fill="none">
    ${[31,62,94,126,158].map(r=>`<circle r="${r}"/>`).join('')}
    <circle r="117" stroke-dasharray="1 5" stroke-width="4"/>
    <path stroke-dasharray="3 5" d="M-168 0H168M0-140V140M-104-104 104 104M-104 104 104-104"/></g>
    <path fill="url(#sweep)" d="M0 0 -55-113.4A126 126 0 0 1 107.4-65.9Z"/>
    <path d="M0 0 107.4-65.9" stroke="#c5fc9e" stroke-width="1.5"/>
    <circle r="4" fill="#fff"/>
    ${dots.map(([x,y,r])=>`<g transform="translate(${x} ${y})" fill="#c4ff99"><circle r="${r*2.5}" opacity=".15"/><circle r="${r}"/></g>`).join('')}
  </svg>`;
}
function overview() {
  const v = data.items.filter(p=>p.source==='v2ex').length;
  const show = data.items.filter(p=>p.kind==='show').length, total=data.items.length;
  const stat=(label,count,cls)=>`<div><span class="dot ${cls}"></span>${label}<b>${count}</b></div>`;
  return `<aside class="overview surface"><div class="row"><h3>近 14 天采样</h3><button class="link" ${act('library')}>线索库 ${icon('next',15)}</button></div>
    <div class="total"><strong>${total}</strong> 条帖子 <button class="history" data-act="history" title="查看采集记录">${data.previous?'本轮新增 '+data.items.filter(t=>t.fresh).length:'首次采集'} ${icon('next',13)}</button></div>
    <div class="bar"><i style="width:${100*v/Math.max(1,total)}%"></i></div>
    <div class="legend">${stat('V2EX',v,'v2ex')}${stat('Hacker News',total-v,'hn')}</div>
    <div class="kinds"><span>提问与讨论 <b>${total-show}</b></span><span>产品展示 <b>${show}</b></span></div></aside>`;
}
function radar() {
  const first=data.topics[0];
  main.innerHTML=`<div class="hero"><section class="feature">
    ${radarArt()}<div class="copy">
    <div class="eyebrow"><span></span>${first?'本期优先验证':'等待匹配'}<i></i>${first?.cross?'跨社区讨论':'公开线索'}</div>
    <h1>${first?.title || '浏览最新线索'}</h1>
    <p>${first?.pitch || '本期规则未匹配到相关讨论。在线索库中搜索你感兴趣的问题。'}</p>
    <div class="actions">${first?.id==='quota'?btn('plan','打开余量计划 '+icon('next',17),'lime'):btn(first?'detail':'library', (first?'查看验证方案':'查看线索')+' '+icon('next',17),'lime',first?.id)}
    ${first?.id==='quota' ? btn('detail','查看选题依据','ghost',first.id) : first ? btn('fromtopic','加入计划','ghost',first.id):''}</div>
    </div></section>${overview()}</div>
    <div class="section-title"><h2>候选选题 <small>${data.topics.length}</small></h2><div class="tabs">
    ${[['all','全部'],['cross','跨社区'],['saved','已收藏']].map(([id,s])=>`<button class="${segment===id?'selected':''}" ${act('segment',id)}>${s}</button>`).join('')}</div></div>
    <div class="cards">${data.topics.filter(t=>segment==='all'||(segment==='cross'?t.cross:saved(t))).map(card).join('') ||
    `<div class="empty surface">${segment==='saved'?'本期还没有收藏，点击选题卡右上角的书签即可收藏。':'没有符合条件的选题。'}</div>`}</div>
    ${segment==='all'&&leads.size?`<div class="section-title"><h2>未归类求助 <small>${leads.size}</small></h2><button class="link" data-act="leads">查看全部 ${icon('next',16)}</button></div>
    <div class="surface uncovered"><p>这些提问还没匹配到预设选题。打开原帖核对实际困难，或用加号把它加入计划。</p>
    ${data.leads.slice(0,4).map(l=>post(posts.get(l.id),true)).join('')}</div>`:''}`;
}
function card(t) {
  const signal=t.asks.length<2?'单条线索':t.cross?'跨社区':'同社区';
  return `<article class="card surface"><div class="row"><div class="meta"><span class="badge ${t.id}">${icon(t.icon,21)}</span>${t.category}</div>${bookmark(t)}</div>
  <h3><button class="cover" ${act('detail',t.id)}>${esc(t.title)}</button></h3><p>${esc(t.pitch)}</p>
  <div class="bottom"><span>${icon('message',15)} ${t.asks.length} 条讨论</span><span>${icon('layers',16)} ${t.shows.length} 个参考</span><em class="${t.cross?'green':''}">${signal}</em></div></article>`;
}
function source(p) {
  return `<span class="source ${p.source}">${p.source==='hn'?'HN':'V2EX'}</span>`;
}
function post(p,add=false) {
  const match=/^(hn|v2ex):([1-9]\d*)$/.exec(p.id);
  if (!match) return '';
  const href=match[1]==='hn'?'https://news.ycombinator.com/item?id='+match[2]:'https://www.v2ex.com/t/'+match[2];
  return `<div class="post">${source(p)}<div><a href="${href}" target="_blank" rel="noopener noreferrer">${esc(p.title)} ${icon('open',13)}</a>
    <div class="post-meta">${date(p.createdAt)} · ${leads.get(p.id)||(p.kind==='show'?'产品展示':p.kind==='ask'?'问答区':'想法')} · ${p.comments} 条回复 ${p.fresh?'<b>本轮新增</b>':p.delta?' <b>+'+p.delta+' 回复</b>':''}</div></div>
    ${add?ib('frompost',p.id,'添加验证任务','plus'):''}</div>`;
}
const statements = t=>[['首版范围',t.limit],['怎样验证',t.test],['继续条件',t.pass],['主要风险',t.risk]];
function detail(t) {
  showModal(t.title,`<div class="row lead"><p>${esc(t.pitch)}</p>${bookmark(t)}</div>
    <div class="actions">${btn('fromtopic',icon('plus',16)+' 加入余量计划','dark',t.id)}${btn('brief',icon('download',16)+' 导出验证卡','',t.id)}</div>
    <div class="sheet">${statements(t).map(([s,v])=>`<div><b>${s}</b><p>${esc(v)}</p></div>`).join('')}</div>
    <details><summary>线索阅读优先级 · ${t.score} 分</summary>
    ${t.parts.map(([s,n,m])=>`<div class="row"><span>${s}</span><b>${n} / ${m}</b></div>`).join('')}
    <p>分数只用于安排核对顺序。按关键词关联，可能误匹配，不能推断付费意愿。</p></details>
    <h3>相关讨论 · ${t.asks.length}</h3>${t.asks.map(id=>post(posts.get(id))).join('')}
    ${t.shows.length?'<h3>产品参考 · '+t.shows.length+'</h3>'+t.shows.map(id=>post(posts.get(id))).join(''):''}`,true);
}
function brief(t) {
  const refs=ids=>ids.map(id=>posts.get(id)).map(i=>'- ['+md(i.title)+']('+i.url+')');
  download(t.title+'-验证卡.md',['# '+t.title,t.pitch,...statements(t).map(([s,v])=>'## '+s+'\n\n'+v),
    '## 讨论原帖\n\n'+refs(t.asks).join('\n'),...(t.shows.length?['## 产品参考\n\n'+refs(t.shows).join('\n')]:[]),
    '## 试验记录\n\n- 日期\n- 实际行为\n- 反对证据\n- 继续、调整或停止的理由'].join('\n\n'));
}
function options(pairs,sel) {return pairs.map(([id,s])=>`<option value="${id}" ${id===sel?'selected':''}>${s}</option>`).join('');}
function library() {
  main.innerHTML=`<div class="pagehead"><h1>线索库</h1><p>查看采到的原帖，点击标题回到社区，点右侧加号把问题记入计划。</p></div>
  <div class="surface library"><div class="filters">
  <label class="search">${icon('search')}<input type="search" maxlength="80" id="query" placeholder="搜索中英文标题" aria-label="搜索标题" value="${esc(query)}"></label>
  <select id="origin" aria-label="来源">${options([['','全部来源'],['v2ex','V2EX'],['hn','Hacker News']],origin)}</select>
  <select id="kind" aria-label="帖子类型">${options([['','全部类型'],['lead','未归类求助'],['ask','提问与讨论'],['show','产品展示'],['fresh','本轮新增'],['rising','回复增长']],kind)}</select>
  <select id="sort" aria-label="排序">${options([['new','最新发布'],['comments','回复最多'],['delta','增长最多']],sort)}</select></div>
  <div class="words">${btn('keyword',icon('plus',15)+' 关注当前搜索','mini')}${profile.keywords.map((w,i)=>`<span class="word"><button ${act('keyword-search',i)}>${esc(w)}</button>${ib('unfollow',i,'取消关注','close')}</span>`).join('')}</div>
  <div id="results"></div></div>`;
  $('#query').oninput=e=>{query=e.target.value;page=0;results();};
  for(const name of ['origin','kind','sort']) $('#'+name).onchange=e=>{
    if(name==='origin') origin=e.target.value;
    if(name==='kind') kind=e.target.value;
    if(name==='sort') sort=e.target.value;
    page=0;results();
  };
  results();
}
function results() {
  const q=query.toLowerCase().trim();
  const arr=data.items.filter(p=>(!origin||p.source===origin)&&p.title.toLowerCase().includes(q)&&
    (!kind || (kind==='lead'?leads.has(p.id):kind==='fresh'?p.fresh:kind==='rising'?p.delta>0:kind==='show'?p.kind==='show':p.kind!=='show')));
  if(sort!=='new') arr.sort((a,b)=>b[sort]-a[sort]);
  const n=15;
  $('#results').innerHTML=`<div class="row summary"><span>共 ${arr.length} 条</span><button class="link" data-act="reset">重置筛选</button></div>`+
    (arr.slice(page*n,(page+1)*n).map(p=>post(p,true)).join('')||'<div class="empty">没有匹配的帖子。可换个关键词或重置筛选。</div>')+
    (arr.length>n?`<div class="pages"><button ${act('prev')} ${!page?'disabled':''}>上一页</button>${page+1} / ${Math.ceil(arr.length/n)}<button ${act('next')} ${(page+1)*n>=arr.length?'disabled':''}>下一页</button></div>`:'');
}
function solution() {return RadarPlan.solve(profile.tasks,profile.remaining,profile.reserve);}
function planner() {
  main.innerHTML=`<div class="pagehead"><h1>余量计划</h1><p>输入当前窗口剩余的额度和想预留的部分，按你的估算挑选价值最高的任务组合。</p></div>
  <div class="planner"><section class="surface budget"><h3>本轮预算</h3><p>手动填写，占整个额度窗口的百分比。</p>
    ${[['remaining','当前剩余'],['reserve','希望预留']].map(([k,v])=>`<label class="budget-input"><span>${v}</span><span><input id="${k}" type="number" min="0" max="100" step="1" value="${profile[k]}" required>%</span></label>`).join('')}
    <div id="allocation"></div><div class="hint">用量是手填估计。这里不读取账户，也不会运行任务或限制真实消耗。完成任务后，请按实际余额更新“当前剩余”。</div>
    ${btn('plan-export',icon('download',17)+' 导出任务清单','dark')}
  </section>
  <section class="surface tasks"><div class="row"><h2>任务清单</h2>${btn('add',icon('plus',17)+' 添加任务','dark')}</div>
  <p>按价值总分选取，同分时优先节省额度。点击铅笔调整估算。</p><div id="task-list"></div>
  </section></div>`;
  for (const k of ['remaining','reserve']) {
    const input=$('#'+k);
    input.oninput=()=>{
      if (!input.validity.valid) return;
      profile[k]=Number(input.value);
      save(); recalculate();
    };
    input.onblur=()=>{ if(!input.validity.valid) { input.value=profile[k];notify('请输入 0 到 100 的整数'); } };
  }
  recalculate();
}
function recalculate() {
  const result=solution(), ids=result.ids, free=profile.remaining-result.cost;
  const prog=(w,cls)=>`<i class="${cls}" style="width:${w}%"></i>`;
  $('#allocation').innerHTML=`<div class="total"><strong>${result.cost}%</strong> 计划使用</div><div class="bar budget-bar">
  ${prog(result.cost,'use')}${prog(result.capacity-result.cost,'free')}${prog(Math.min(profile.reserve,profile.remaining),'hold')}</div>
  <div class="row"><span>可分配 ${result.capacity}%</span><span>预计余下 ${free}%</span></div>
  <div class="suggest">${profile.reserve>profile.remaining?'余额已低于预留值，本轮暂停安排。':!ids.length?'没有能排入预算的未完成任务。':'建议做 '+ids.length+' 项，合计价值 '+result.value+' 分。'}</div>`;
  const tasks=profile.tasks, chosen=tasks.filter(t=>ids.includes(t.id));
  const groups=[['建议本轮完成',chosen],['留待下轮',tasks.filter(t=>!t.done&&!ids.includes(t.id))],['已完成',tasks.filter(t=>t.done)]];
  $('#task-list').innerHTML=groups.filter(([,arr])=>arr.length).map(([s,arr])=>`<h4>${s} · ${arr.length}</h4>`+
    arr.map(t=>`<div class="task ${t.done?'done':''}"><input type="checkbox" ${act('done',t.id)} ${t.done?'checked':''} aria-label="标记完成 ${esc(t.title)}">
    <div><strong>${esc(t.title)}</strong><div class="post-meta">预算 ${t.cost}%　价值 ${t.value} / 5 ${t.id.startsWith('eg')?'　示例':''}</div></div>
    ${ib('edit',t.id,'编辑任务','edit')}${ib('remove',t.id,'删除任务','trash')}</div>`).join('')).join('') ||
    '<div class="empty">还没有任务。可自行添加，也可以从选题卡加入。</div>';
  if(tasks.some(t=>t.id.startsWith('eg'))) $('#task-list').innerHTML+='<button class="link" data-act="clear-eg">移除所有示例</button>';
}
function editTask(task,title='') {
  if (!task && profile.tasks.length>=200) return notify('任务已达 200 项，请先整理清单');
  showModal(task?'编辑任务':'添加到余量计划',`<form id="task-form"><label>任务及验收目标
    <textarea required maxlength="160" name="title" rows="3">${esc((task?.title ?? title).slice(0,160))}</textarea></label>
    <div class="row inputs"><label>预算占整个窗口的百分比<input type="number" name="cost" required min="1" max="100" step="1" value="${task?.cost??10}"></label>
    <label>价值分<select name="value">${options([5,4,3,2,1].map(n=>[n,n+' 分']),task?.value??3)}</select></label></div>
    <p>预算由你估算。价值为 1 到 5 分，5 分最高。</p>
    <div class="actions"><button class="button dark" type="submit">保存任务</button><button class="button" type="button" data-act="close">取消</button></div></form>`);
  $('#task-form').onsubmit=e=>{
    e.preventDefault();
    const form=new FormData(e.target), label=form.get('title').trim();
    if (!label || label.length>160) {e.target.elements.title.focus();return;}
    const fields={title:label,cost:Number(form.get('cost')),value:Number(form.get('value'))};
    if (task) {
      Object.assign(task,fields);
      if(task.id.startsWith('eg')) task.id='t'+crypto.randomUUID();
    } else profile.tasks.push({...fields,id:'t'+crypto.randomUUID(),done:false});
    save();dialog.close();go('plan');notify('已保存任务');
  };
  $('#task-form textarea').focus();
}
function planExport() {
  const r=solution();
  const text=['# 本轮余量计划','','剩余 '+profile.remaining+'%　预留 '+profile.reserve+'%　计划使用 '+r.cost+'%','',
    '用量均按整个窗口手工估算，完成一项后请重新核对余额。',''];
  for (const [s,filter] of [['本轮建议',t=>r.ids.includes(t.id)],['下轮再看',t=>!r.ids.includes(t.id)&&!t.done],['已完成',t=>t.done]]) {
    const group=profile.tasks.filter(filter);
    if(group.length) text.push('## '+s,'',...group.map(t=>'- ['+(t.done?'x':' ')+'] '+md(t.title)+'（预算 '+t.cost+'%，价值 '+t.value+'/5）'),'');
  }
  download('余量计划.md',text.join('\n'));
}
function showHistory() {
  showModal('采集记录',`<p>最多列出最近 60 次有结果的采集。新增按本次首次收录计算，回温是回复数上升的旧帖数。</p>
    <table><thead><tr><th>本机时间</th><th>收录</th><th>新增</th><th>回温</th></tr></thead><tbody>
    ${(data.runs||[]).slice().reverse().map(r=>`<tr><td>${date(r.now,true)}${r.partial?' · 部分失败':''}</td><td>${r.total}</td><td>${r.added??'—'}</td><td>${r.rising??'—'}</td></tr>`).join('')}</tbody></table>
    <div class="actions">${btn('fresh','查看本轮新增','dark')}${btn('rising','查看回复增长')}</div>`);
}
function help() {
  showModal('关于拾题',`<div class="prose">
    <h3>采集范围</h3><p>上次成功处理于 ${esc(new Date(data.now).toLocaleString('zh-CN',{hour12:false}))}。V2EX 采集问与答、分享创造和奇思妙想，Hacker News 通过 Algolia 采集近一周的 Ask HN 和 Show HN 样本。按帖子编号去重，滚动保留发布于近 14 天内的最多 3000 条。来源分区可能混入闲聊。</p>
    ${Object.entries(data.reads).map(([k,r])=>`<div class="row"><b>${k==='hn'?'Hacker News':'V2EX'}</b><span>本轮读取 ${r.count} 条 · ${r.asOf ? date(r.asOf,true):'暂无成功记录'}</span></div>`).join('')}
    <h3>选题如何出现</h3><p>按预设中英文词组匹配讨论标题，少数主题也看正文关键词。预设方案需至少一条相关讨论才会出现。讨论数最多 40 分，两社区都有讨论加 20 分，近 72 小时的讨论最多 15 分，有回复的讨论最多 15 分，有产品参考加 10 分。点击选题查看明细。分数用于阅读排序，实际需求需要访谈或试用验证。</p>
    <h3>怎样更新</h3><p>双击同目录的“更新雷达.cmd”重新采集，或用“持续采集.cmd”每 3 小时更新。页面是静态快照，更新后重新打开或刷新。导出简报及任务无需联网。</p>
    <h3>个人记录</h3><p>收藏、搜索词和任务存于当前浏览器。移动文件、切换浏览器或清除数据可能导致记录丢失，建议先备份。导入会替换当前记录。</p>
    <div class="actions">${btn('backup','导出备份','dark')}${btn('import','导入备份')}${btn('history','采集记录')}</div></div>`);
}
function view() {return ['#plan','#library'].includes(location.hash)?location.hash.slice(1):'radar';}
function go(name) {
  if(dialog.open)dialog.close();
  if(view()===name) render();
  else location.hash=name;
}
function render() {
  const tab=view();
  if(dialog.open)dialog.close();
  $$('nav a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+tab?'page':'false'));
  $('#download').innerHTML=icon('download',16)+(tab==='plan'?'导出清单':'导出简报');
  if(tab==='plan')planner();else if(tab==='library')library();else radar();
  scrollTo(0,0);
}
function removeTasks(test) {
  undo=profile.tasks;
  profile.tasks=profile.tasks.filter(t=>!test(t));save();recalculate();
  notify('已移除任务',true);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(!b)return;
  const {act:a,id}=b.dataset;
  const t=topic(id), task=profile.tasks.find(t=>t.id===id);
  switch(a){
    case 'help':help();break;
    case 'history':showHistory();break;
    case 'leads':case 'fresh':case 'rising':
      kind=a==='leads'?'lead':a;origin=query='';sort=a==='rising'?'delta':'new';page=0;go('library');break;
    case 'close':dialog.close();break;
    case 'plan':case 'library':go(a);break;
    case 'segment':segment=id;radar();break;
    case 'detail':detail(t);break;
    case 'save':
      profile.saved=saved(t)?profile.saved.filter(s=>s!==id):[...profile.saved,id];
      save();radar();if(dialog.open)b.outerHTML=bookmark(t);break;
    case 'brief':brief(t);break;
    case 'download':
      if(view()==='plan')planExport();
      else download('选题简报.md',data.digest);
      break;
    case 'backup':download('拾题-本地记录.json',JSON.stringify(profile,null,2));break;
    case 'import':$('#restore').click();break;
    case 'add':editTask();break;
    case 'fromtopic':editTask(null,'验证「'+t.title+'」　'+t.test);break;
    case 'frompost':editTask(null,'核对原帖并提炼一个可验证的问题　'+posts.get(id).title.slice(0,80)+' '+posts.get(id).url);break;
    case 'edit':editTask(task);break;
    case 'remove':removeTasks(t=>t.id===id);break;
    case 'clear-eg':removeTasks(t=>t.id.startsWith('eg'));break;
    case 'undo':if(undo){profile.tasks=undo;undo=null;save();if(view()==='plan')recalculate();notify('已恢复任务');}break;
    case 'done':task.done=b.checked;save();recalculate();break;
    case 'plan-export':planExport();break;
    case 'prev':case 'next':page+=a==='next'?1:-1;results();scrollTo(0,0);break;
    case 'reset':query=origin=kind='';sort='new';page=0;library();break;
    case 'keyword':
      if(!query.trim()||query.trim().length>40){notify('先输入 1 到 40 个字的关键词');$('#query').focus();break;}
      if(profile.keywords.includes(query.trim())){notify('已关注该关键词');break;}
      if(profile.keywords.length>=12){notify('最多关注 12 个关键词');break;}
      profile.keywords.push(query.trim());save();library();break;
    case 'keyword-search':query=profile.keywords[id];page=0;library();break;
    case 'unfollow':profile.keywords.splice(Number(id),1);save();library();break;
  }
});
$('#restore').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try {
    if(file.size>1024*1024)throw Error();
    const next=validate(JSON.parse(await file.text()));
    if(confirm('用备份替换当前的任务、关注词和收藏？')) {profile=next;save();render();notify('已恢复备份');}
  }catch{alert('无法导入，请使用拾题导出的 JSON 备份。');}
  e.target.value='';
};
window.addEventListener('hashchange',render);
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
window.addEventListener('storage',e=>{if(e.key===key&&e.newValue)try{profile=validate(JSON.parse(e.newValue));if(!dialog.open)render();}catch{}});
$('#time').innerHTML='<i></i>快照更新 '+date(data.now,true);
$('.tools .icon').innerHTML=icon('help',19);
if (data.warnings.length) $('#notice').innerHTML='<div class="warning">'+data.warnings.map(esc).join('　')+'</div>';
render();
})();
