const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
process.chdir(__dirname);
fs.mkdirSync('dist/fonts',{recursive:true});
require('esbuild').buildSync({
  entryPoints:['src/main.jsx'],bundle:true, target:'es2022',
  define:{'process.env.NODE_ENV':'"production"'}, minify:true,
  legalComments:'eof',outfile:'dist/app.js'
});
execFileSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-i','src/app.css','-o','dist/app.css','--minify'],{stdio:'inherit'});
fs.cpSync('sample','dist/sample',{recursive:true});
let html=fs.readFileSync('index.html','utf8');
let css=fs.readFileSync('dist/app.css','utf8');
const fonts={
  inter:'@fontsource-variable/inter/files/inter-latin-wght-normal',
  'inter-ext':'@fontsource-variable/inter/files/inter-latin-ext-wght-normal',
  outfit:'@fontsource-variable/outfit/files/outfit-latin-wght-normal',
  opensans:'@fontsource-variable/open-sans/files/open-sans-latin-wght-normal',
  bebas:'@fontsource/bebas-neue/files/bebas-neue-latin-400-normal',
  playfair:'@fontsource/playfair-display/files/playfair-display-latin-400-normal',
  'playfair-b':'@fontsource/playfair-display/files/playfair-display-latin-700-normal'
};
for(const [name,source] of Object.entries(fonts)){
  const src='node_modules/'+source+'.woff2', dst='fonts/'+name+'.woff2';
  if(fs.existsSync(src))fs.copyFileSync(src,'dist/'+dst);
  else {
    if(name==='inter')html=html.replace(/<link rel="preload".*?>/,'');
    const fallback=({inter:'Segoe UI','inter-ext':'Segoe UI',outfit:'Outfit',opensans:'Open Sans',bebas:'Impact',playfair:'Georgia','playfair-b':'Georgia Bold'})[name];
    css=css.replaceAll('url('+dst+') format("woff2")','local("'+fallback+'")').replaceAll('url('+dst+') format(woff2)','local("'+fallback+'")');
  }
}
fs.writeFileSync('dist/index.html',html);
fs.writeFileSync('dist/app.css',css);

// Self-contained build for machines without a server or package manager.
const samples={};
for (const f of ['walkthrough.webm',...fs.readdirSync('sample/masal').map(n=>'masal/'+n)]){
  const mime={json:'application/json',svg:'image/svg+xml',webm:'video/webm',mp4:'video/mp4'}[f.split('.').pop()];
  if(mime)samples['sample/'+f]='data:'+mime+';base64,'+fs.readFileSync('sample/'+f).toString('base64');
}
const js=fs.readFileSync('dist/app.js','utf8').replace(/<\/script/gi,'<\\/script');
const embedded=css.replace(/url\(["']?(fonts\/[\w-]+\.woff2)["']?\)/g,(_,f)=>'url(data:font/woff2;base64,'+fs.readFileSync('dist/'+f).toString('base64')+')');
const offline=html.replace(/<link rel="preload".*?>/,'').replace('<link rel="stylesheet" href="app.css">',()=>'<style>'+embedded+'</style>')
.replace('<script src="app.js" defer></script>',()=>'<script>window.visionSamples='+JSON.stringify(samples)+';</script><script>'+js+'</script>');
fs.writeFileSync('VISION.html',offline);
const notices=fs.readFileSync('THIRD-PARTY.txt','utf8').replaceAll('--','- -');
fs.appendFileSync('VISION.html','\n<!--\n'+notices+'\n-->\n');
fs.copyFileSync('THIRD-PARTY.txt','dist/THIRD-PARTY.txt');
