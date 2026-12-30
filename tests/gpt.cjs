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
await click('[data-second]');await page.waitForSelector('[data-clip]');
await click('[data-orb]');await click('[role="tab"][title="ChatGPT"]');
const box=page.locator('[aria-label="Ask VISION to edit"]');
const ask=async t=>{await box.fill(t);await box.press('Enter')};
const respond=async t=>{await page.locator('[aria-label="ChatGPT reply"]').fill(t);await click('[data-gpt-apply]')};
const count=await ev(()=>__v.S().project.clips.length);
await ask('Add a headline and a marker');
assert((await page.locator('[aria-label="Prompt for ChatGPT"]').inputValue()).includes('Add a headline and a marker'));
await respond('{"steps":[{"op":"constructor"}]}');
assert((await page.locator('[role="alert"]').innerText()).includes('Unknown operation'));
await respond('{"steps":[{"op":"speed","args":{"rate":"oops"}}]}');
assert((await page.locator('[role="alert"]').innerText()).includes('rate'));
const plan=JSON.stringify({steps:[{op:'addText',args:{text:'After the first call',at:0,position:'top',seconds:2}},{op:'marker',args:{at:2,label:'Next'}}],reply:'Done'});
await respond(plan);await click('[data-reject]');assert.equal(await ev(()=>__v.S().project.clips.length),count);
await ask(plan);await click('[data-accept]');assert.equal(await ev(()=>__v.S().project.clips.length),count+1);
await key('Control+z');assert.equal(await ev(()=>__v.S().project.clips.length),count);
console.log('ChatGPT edit, invalid plans, preview, reject, accept and undo passed');
await click('[aria-label="Close assistant"]');await click('[data-ws="generate"]');
await page.selectOption('[aria-label="Model"]','gpt');await click('[data-gen]');
await respond(JSON.stringify(['Morning','Transit','Arrive'].map((text,i)=>({visual:text,dur:10,vo:'Scene '+i,text,g:'skyline',cam:'in',trans:'fade',sound:'none'}))));
await click('[data-send]');await page.waitForFunction(()=>__v.S().view==='edit');assert.equal(await ev(()=>__v.S().storyboard.scenes.length),3);
console.log('Storyboard to timeline passed');
await click('[data-ws="auto"]');await page.getByText('Use sample footage',{exact:true}).click();
for(let i=0;i<3;i++)await click('[data-next]:enabled');await click('[data-gpt-script]');await respond('Every visit starts with a conversation.');
assert.equal(await page.locator('textarea[placeholder="Paste what is said in the footage"]').inputValue(),'Every visit starts with a conversation.');
console.log('Script passed');assert.deepEqual(err,[]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

