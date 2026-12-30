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
await click('[data-ws="auto"]');
await page.getByText('Use sample footage',{exact:true}).click();
await page.waitForSelector('[data-next]:enabled',{timeout:18000});
for(let i=0;i<3;i++)await click('[data-next]');
await click('[data-generate]');
try{await page.waitForSelector('[data-openedit]',{timeout:40000});}catch(e){console.log((await txt()).slice(-1300));throw e}
console.log((await txt()).slice(-900));await click('[data-openedit]');await wait(350);
const {clips,duration}=await ev(()=>__v.S().project);
assert(clips.length>=2 && duration>1);
console.log('Auto edit:',clips.length,duration);
const [file]=await Promise.all([page.waitForEvent('filechooser',{timeout:20000}),click('[data-import]')]);
await (await file).setFiles('sample/masal/shot1.mp4');
const asset=page.locator('button[title^="shot1.mp4:"]');await asset.waitFor({timeout:16000});await asset.click();
assert.equal(await ev(()=>__v.S().project.clips.length),clips.length+1);
await key('Control+z');assert.equal(await ev(()=>__v.S().project.clips.length),clips.length);
await key('Control+Shift+z');await key('Control+d');assert.equal(await ev(()=>__v.S().project.clips.length),clips.length+2);
console.log('upload and duplicate OK');await click('[data-orb]');await page.locator('[data-suggest]').filter({hasText:'background colour'}).click();
await page.locator('[data-reject]').first().click();assert.equal(await ev(()=>__v.S().pending),null);
await page.locator('[data-suggest]').filter({hasText:'background colour'}).click();
await click('[data-accept]');await key('Control+z');
console.log('Assistant accept, reject, undo OK');
const check=await ev(async()=>{
  const {O,S,bufferOf,importFile}=__v;
  const a=Object.values(S().media).find(m=>m.name.endsWith('.webm'));
  const b=bufferOf(a.id);
  const quiet=__v.analyse(a.id).silent;
  if(!quiet.length)throw new Error('missing test silence');
  const voice=__v.analyse(a.id).speech.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
  const gap=quiet.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];
  const dur=Math.min(voice[1]-voice[0],gap[1]-gap[0]);
  const sample=(id,at,track)=>({id,type:'audio',mediaId:a.id,start:0,in:at,dur,track});
  const P={clips:[sample('a',gap[0],'a'),sample('b',voice[0],'b')],tracks:[{id:'a'},{id:'b'}],markers:[]};
  const result=O.removeSilence(P,{ids:['a']});
  return [result.removed,dur];
});
assert.equal(check[0],0);assert(check[1]>.5);console.log('Overlapping voice preserved:',check[1]);
assert.deepEqual(err,[]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})