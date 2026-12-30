const api=require('../openai.cjs');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
(async()=>{
  const key='unit-test-value';delete process.env.OPENAI_API_KEY;
  async function call({url='/api/vision/gpt',origin='http://127.0.0.1:4179',input='Make a storyboard',fail=false}={}){
    const req=Readable.from([Buffer.from(JSON.stringify({input}))]);
    req.headers={host:'127.0.0.1:4179',origin,'x-vision-request':'1','content-type':'application/json'};
    req.method=url.endsWith('status')?'GET':'POST';req.url=url;
    const res=new EventEmitter();
    let code,payload;
    res.writeHead=x=>code=x;
    res.end=s=>{assert(!s.includes(key));payload=JSON.parse(s)};
    await api(req,res,4179,async (url,opts)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      assert.equal(opts.headers.Authorization,'Bearer '+key);
      assert.equal(JSON.parse(opts.body).store,false);
      if(fail)return {ok:false,status:429};
      return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Example response'}]}]})};
    });
    return {code,payload};
  }
  assert.equal((await call()).code,503);
  process.env.OPENAI_API_KEY=key;
  assert.equal((await call({url:'/api/vision/status'})).payload.configured,true);
  assert.equal((await call({origin:'https://example.org'})).code,403);
  assert.equal((await call({input:'a'.repeat(66000)})).code,413);
  assert.equal((await call({fail:true})).code,502);
  assert.equal((await call()).payload.text,'Example response');
  console.log('API adapter passed with a mocked OpenAI response');
})().catch(e=>{console.error(e);process.exitCode=1});
