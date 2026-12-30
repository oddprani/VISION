import React,{useEffect,useRef,useState} from 'react';
import {useS,set,S} from '../engine/store.js';
import {Btn,Modal} from './kit.jsx';

const label={edit:'Timeline edit',board:'Storyboard',script:'Voiceover script'};
export function GPTDialog(){
  const req=useS(s=>s.gptDialog),incoming=useS(s=>s.gptIncoming);
  if(req)return <Request req={req} incoming={incoming?.kind===req.kind?incoming:null}/>;
  if(!incoming)return null;
  return <div className="fixed left-1/2 top-14 z-[72] flex -translate-x-1/2 items-center gap-2 rounded-md border border-acc bg-panel p-2 shadow-xl">
    <span className="text-xs">ChatGPT · {label[incoming.kind]} ready</span>
    <Btn sm v="pri" onClick={()=>{set({gptReview:true})}}>Review</Btn>
    <Btn sm onClick={()=>set({gptIncoming:null,gptReview:false})}>Dismiss</Btn><Incoming data={incoming}/>
  </div>;
}
function Incoming({data}){
  const review=useS(s=>s.gptReview);
  if(!review)return null;
  return <Modal title={label[data.kind]+' from ChatGPT'} onClose={()=>set({gptReview:false})}>
    <p className="mb-3 text-sm">{data.kind==='edit'?'Check the open project before you preview this plan. You can still reject the changes.':data.kind==='board'?'Choose ChatGPT under Generate and create a storyboard. The reply will be prefilled.':'In Auto edit choose Draft script with ChatGPT. The reply will be prefilled.'}</p>
    <textarea className="fld font-mono text-xs" rows={8} readOnly value={data.value} onFocus={e=>e.target.select()}/>
    {data.kind==='edit'&&<Btn v="pri" onClick={()=>{set({gptReview:false,gptIncoming:null,view:'edit',aiOpen:true,assistantMode:'gpt'});import('../engine/ai.js').then(m=>m.command(data.value,{gpt:true}))}}>Preview on current timeline</Btn>}
  </Modal>;
}
function Request({req,incoming}){
  const model=useS(s=>s.caps.gpt);
  const [reply,update]=useState(incoming?.value||''),[error,fail]=useState(''),[busy,loading]=useState(false),[note,show]=useState('');
  const box=useRef(),ctl=useRef();
  useEffect(()=>()=>ctl.current?.abort(),[]);
  const copy=async()=>{
    try{await navigator.clipboard.writeText(req.prompt);show('Copied. Paste it into ChatGPT.')}
    catch{box.current.focus();box.current.select();show('Press Ctrl+C or ⌘C to copy the selected prompt.')}
  };
  const submit=text=>{
    try{req.apply(text);if(incoming)set({gptIncoming:null,gptReview:false});}
    catch(e){fail(e.message)}
  };
  const api=async()=>{
    if(busy)return;
    fail('');loading(true);ctl.current=new AbortController();
    try{
      const r=await fetch('/api/vision/gpt',{method:'POST',headers:{'Content-Type':'application/json','X-Vision-Request':'1'},body:JSON.stringify({input:req.prompt}),signal:ctl.current.signal});
      const data=await r.json();
      if(!r.ok||!data.text)throw Error(data.error||'No text returned. Use the manual option below.');
      update(data.text);submit(data.text);
    }catch(e){if(e.name!=='AbortError')fail(e.message)}finally{loading(false)}
  };
  const sendHost=async()=>{
    try{await window.openai.sendFollowUpMessage({prompt:req.prompt});show('Request sent. Paste the reply below.')}
    catch{fail('ChatGPT could not receive the request. Copy the prompt instead.')}
  };
  return <Modal title={'ChatGPT · '+label[req.kind]} wide={550} onClose={req.cancel} foot={<><Btn onClick={req.cancel}>Cancel</Btn><Btn v="pri" disabled={busy||!reply.trim()} onClick={()=>submit(reply)} data-gpt-apply>{req.kind==='edit'?'Preview edits':req.kind==='board'?'Build storyboard':'Use script'}</Btn></>}>
    <div className="space-y-3 text-sm">
    <p className="text-mut">Review the prompt before sharing it. It includes your request{req.kind==='edit'?' and timeline details, including clip names':''}. Your footage stays in VISION.</p>
    <textarea ref={box} aria-label="Prompt for ChatGPT" className="fld font-mono text-xs" readOnly rows={5} value={req.prompt} onFocus={e=>e.target.select()}/>
    {model&&<div className="flex flex-wrap items-center gap-2"><Btn data-gpt-api v="pri" onClick={api} disabled={busy}>{busy?'Requesting…':'Send via OpenAI API'}</Btn><span className="text-xs text-mut">{model} · API usage billed separately</span></div>}
    <div className="flex flex-wrap items-center gap-2">
    {typeof window.openai?.sendFollowUpMessage==='function'&&<Btn onClick={sendHost}>Send to this chat</Btn>}
    <Btn onClick={copy} v={model?'plain':'pri'}>Copy prompt</Btn>
    <a className="text-[#c4b5fd] underline" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a>
    </div>
    {note&&<p role="status" className="text-xs text-mut">{note}</p>}
    <label className="block space-y-1"><span>Paste the {req.kind==='script'?'script':'JSON reply'} from ChatGPT</span>
      <textarea className="fld font-mono text-xs" aria-label="ChatGPT reply" rows={5} value={reply} onChange={e=>{update(e.target.value);fail('')}} onKeyDown={e=>e.stopPropagation()} placeholder={req.kind==='edit'?'{"steps":[…],"reply":"…"}':'Paste here'}/>
    </label>
    {error&&<p role="alert" className="text-bad">{error}</p>}
    </div>
  </Modal>;
}