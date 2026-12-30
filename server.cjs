const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'dist'), port=Number(process.env.PORT||4179);
const types={html:'text/html',css:'text/css',js:'application/javascript',svg:'image/svg+xml',json:'application/json',mp4:'video/mp4',webm:'video/webm',woff2:'font/woff2'};
http.createServer((req,res)=>{
  if(req.url.startsWith('/api/vision/'))return require('./openai.cjs')(req,res,port);
  const fail=code=>{res.writeHead(code); res.end()};
  try{
    if(!['GET','HEAD'].includes(req.method))return fail(405);
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
    if(!file.startsWith(root+path.sep)||name.includes(':')||!fs.statSync(file).isFile())return fail(404);
    const size=fs.statSync(file).size;
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    const start=range?Number(range[1]):0,end=range?.[2]?Math.min(size-1,Number(range[2])):size-1;
    if(start>end)return fail(416);
    res.writeHead(range?206:200,{'Content-Type':types[file.split('.').pop()]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
  }catch{fail(404)}
}).on('error',e=>{console.error(e.message);process.exitCode=1}).listen(port,'127.0.0.1',()=>console.log('VISION  http://127.0.0.1:'+port));
