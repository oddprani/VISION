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
for(const t of ['Audio','Text','Captions','Transitions','Effects','Motion','Stock','Brand','Templates','Media']){
 await page.locator('nav[aria-label="Library"]').getByRole('button',{name:t,exact:true}).click();
 console.log(t,await ev(()=>__v.S().leftTab));assert(!(await txt()).includes('workspace hit an error'));
}
await click('[data-ws="auto"]');console.log((await txt()).slice(-650));await snap('auto');

assert.deepEqual(err,[]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})