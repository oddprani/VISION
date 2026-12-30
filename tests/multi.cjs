require('node:fs').mkdirSync('test-results',{recursive:true});
const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
try{
const page=await b.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
page.setDefaultTimeout(30000);
const err=[];
page.on('pageerror',e=>{console.log('ERROR',e.stack?.slice(0,600));err.push(e.message)});
page.on('console',c=>{if(['warning','error'].includes(c.type())&&!c.text().includes('willReadFrequently'))console.log(c.type(),c.text().slice(0,300))});
const ev=f=>page.evaluate(f), click=s=>page.locator(s).first().click(), key=k=>page.keyboard.press(k), wait=t=>page.waitForTimeout(t), snap=n=>page.screenshot({path:'test-results/'+n+'.jpg',quality:80}), txt=()=>page.locator('body').innerText();
const ready=()=>page.waitForFunction(()=>window.__v?.S().ready);
await page.goto(require('node:url').pathToFileURL(require('node:path').resolve('VISION.html')).href+'?test');await ready();
const masal=async()=>{await click('[data-masal]');await page.waitForFunction(()=>__v.S().view==='edit'&&!__v.S().importing,null,{timeout:30000});await wait(400)};
await click('[data-second]');
await page.waitForSelector('[data-clip]',{timeout:20000});
console.log(await ev(()=>[__v.S().project.name,Object.keys(__v.S().media).length]));
await wait(600);await key("Space");await wait(800);
await key("Space");assert(await ev(()=>__v.PL.time()>0));
await click('[aria-label="Go to start"]');
await key('ArrowRight');assert.equal(await ev(()=>__v.PL.time()),1/30);
await key('Control+s');await page.waitForFunction(()=>__v.S().saved==='saved');
await page.reload();await ready();assert.equal(await ev(()=>__v.S().project.name),'MASAL AI - The second call');
await click('[data-ws="edit"]');
await key('Control+e'); await page.waitForSelector('[data-doexport]:enabled');
await click('[data-doexport]');await click('[aria-label="Cancel render"]');
await page.waitForSelector('[data-render="cancelled"]',{timeout:18000});
console.log('Playback, frame step, reload, cancel OK');
for (const format of ['mp4','webm','gif','png']){
 const r=await page.evaluate(async format=>{
  const {renderProject,S}=__v;
  const x=await renderProject(S().project,{format,res:'480p',fps:24,bitrate:4,audio:128,range:[1.5,1.875]});
  const a=document.createElement('a');a.href=URL.createObjectURL(x.blob);a.download='test.'+x.ext;document.body.append(a);a.id='qa'+format;a.textContent='Save '+format;
  return [x.ext,x.size,x.frames];
 },format);
 console.log(format,r);assert(r[1]>1000);
 const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#qa'+format).evaluate(a=>a.click())]);
 await dl.saveAs('test-results/test.'+r[0]);
}
console.log(await ev(async()=>{const p=structuredClone(__v.S().project);p.clips[0].mediaId='missing';try{await __v.renderProject(p,{format:'png',res:'480p',fps:24,range:[0,.05]});throw Error('expected Missing media')}catch(e){if(!e.message.startsWith('Missing media'))throw e;return e.message}}));
assert.deepEqual(err,[]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})