// Optional browser smoke test. The project itself does not use Playwright.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
  const out=path.resolve(__dirname,'../data/qa');
  await fs.mkdir(out,{recursive:true});
  const html=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
  try {
    const context=await browser.newContext({viewport:{width:1440,height:960},offline:true});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
    page.setDefaultTimeout(4500);
    const click=sel=>page.locator(sel).first().click();
    const check=async name=>{
      await page.screenshot({path:path.join(out,name+'.png')});
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.ok(overflow<=1,name+' horizontal scroll '+overflow);
    };
    async function download(sel,ext) {
      const [d]=await Promise.all([page.waitForEvent('download'),click(sel)]);
      assert(d.suggestedFilename().endsWith(ext));
      const content=await fs.readFile(await d.path(),'utf8');
      assert(content.length>40 && content!=='undefined');
      return content;
    }
    await page.goto(html);
    await check('desktop');
    await click('[data-act=history]');
    assert.ok(await page.locator('tbody tr').count()>=1);
    await click('[data-act=fresh]');
    await page.waitForSelector('#kind');
    assert.equal(await page.inputValue('#kind'),'fresh');
    await click('nav [href="#radar"]');
    await page.waitForSelector('.hero');
    if (await page.locator('[data-act=leads]').count()) {
      await click('[data-act=leads]');
      await page.waitForSelector('.post');
      assert.equal(await page.inputValue('#kind'),'lead');
      await click('nav [href="#radar"]');
      await page.waitForSelector('.hero');
    }
    const digest=await download('#download','.md');
    assert.equal(digest,await fs.readFile(path.resolve(__dirname,'../今日简报.md'),'utf8'));
    const cards=await page.locator('.card').count();
    if(cards){
      await click('.card [data-act=save]');
      await page.reload();
      await click('[data-id=saved]');
      assert.equal(await page.locator('.card').count(),1);
      await click('.cover');
      await check('detail');
      assert.match(await download('[data-act=brief]','.md'),/继续条件/);
      await click('[data-act=fromtopic]');
      await click('#task-form [type=submit]');
      await page.waitForSelector('#remaining');
      assert.equal(await page.locator('.task').count(),7);
    }
    await click('a[href="#library"]');
    await click('[data-act=reset]');
    await page.fill('#query','abc未命中');
    await click('[data-act=keyword]');
    assert.equal(await page.locator('.post').count(),0);
    await click('[data-act=reset]');
    await page.selectOption('#origin','v2ex');
    assert.equal(await page.locator('.post .hn').count(),0);
    await check('library');
    await click('[data-act=reset]');
    await click('.post [data-act=frompost]');
    await page.fill('textarea','验证 <b>不会变成 HTML</b>');
    await click('form [type=submit]');
    await page.waitForSelector('#remaining');
    await check('plan');
    await page.fill('#remaining','10');
    assert.match(await page.locator('.suggest').innerText(),/低于预留/);
    await page.fill('#remaining','70');
    await click('[data-act=clear-eg]');
    await click('[data-act=undo]');
    await click('[data-act=edit]');
    await page.fill('textarea','已编辑');
    await click('form [type=submit]');
    await click('[data-act=done]');
    await click('[data-act=remove]');
    await click('[data-act=undo]');
    await page.reload();
    assert.equal(await page.locator('.task.done').count(),1);
    assert.equal(await page.locator('.task b').count(),0);
    assert.match(await download('#download','.md'),/已编辑/);
    await click('.tools [data-act=help]');
    const backed=await download('[data-act=backup]','.json');
    assert.equal(JSON.parse(backed).keywords.length,1);
    const before=await page.locator('.task').count();
    await click('[data-act=close]');
    await click('[data-act=clear-eg]');
    await click('.tools [data-act=help]');
    page.on('dialog',d=>d.accept());
    await page.setInputFiles('#restore',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(backed)});
    await page.waitForSelector('dialog[open]',{state:'hidden'});
    assert.equal(await page.locator('.task').count(),before);
    for (const w of [390,320,768,1024]) {
      await page.setViewportSize({width:w,height:850});
      for(const view of ['radar','plan','library']) {
        await click('nav a[href="#'+view+'"]');
        await page.waitForSelector({radar:'.hero',plan:'#remaining',library:'#results'}[view]);
        await check(view+w);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Offline UI OK.',cards,'topics; screenshots in data/qa');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
