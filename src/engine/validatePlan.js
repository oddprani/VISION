// Treat all model output as data. Reject unknown actions before proposing any changes.
const required={
  captions:['script'],aspect:['ratio'],fit:['seconds'],background:['color'],template:['id'],brand:['name'],
  speed:['rate'],volume:['value'],look:['id'],addText:['text'],setText:['text'],setProp:['prop','value']
};
const ranges={at:[0,36000],seconds:[.04,3600],amount:[101,300],volume:[0,300],rate:[.25,4]};
const properties={x:[-20000,20000],y:[-20000,20000],scale:[1,1000],rotation:[-3600,3600],opacity:[0,100],blur:[0,100],brightness:[-100,100],contrast:[-100,100],saturation:[-100,100],size:[1,1000]};
const goodNumber=(v,[min,max])=>Number.isFinite(v)&&v>=min&&v<=max;
const hex=c=>typeof c==='string'&&/^#[\da-f]{6}$/i.test(c);
const obj=o=>o && typeof o==='object'&&!Array.isArray(o);
export function validatePlan(data,ops){
  const bad=msg=>{throw Error('Invalid edit plan. '+msg)};
  if(!Array.isArray(data?.steps)||data.steps.length>12)bad('Use at most 12 steps.');
  for(const step of data.steps){
    const op=step?.op,a=step?.args??{};
    if(typeof op!=='string'||!Object.hasOwn(ops,op)||!obj(a))bad('Unknown operation or invalid arguments.');
    for(const k of required[op]||[])if(!Object.hasOwn(a,k))bad(op+' needs '+k+'.');
    for(const [k,v] of Object.entries(a)){
      if(Object.hasOwn(ranges,k)){if(!goodNumber(v,ranges[k]))bad('Check '+k+'.');}
      else if(k==='value'){
        if(op==='setProp'&&a.prop==='color'){if(!hex(v))bad('Use a hex color.');}
        else if(op==='volume'?!goodNumber(v,[0,300]):!Object.hasOwn(properties,a.prop)||!goodNumber(v,properties[a.prop]))bad('Check the property value.');
      }else if(k==='color'){if(!hex(v))bad('Use a hex color.');}
      else if(k==='all'){if(typeof v!=='boolean')bad('Expected true or false.');}
      else if(k==='data'){
        if(!Array.isArray(v)||!v.length||v.length>20||v.some(d=>!obj(d)||typeof d.k!=='string'||!goodNumber(d.v,[0,1e12])))bad('Check chart labels and values.');
      }else if(!['name','script','style','ratio','text','id','type','about','target','position','label','prop'].includes(k)||
        typeof v!=='string'||!v.trim()||v.length>(k==='script'?12000:1200)||Object.hasOwn(Object.prototype,v))bad('Check '+k+'.');
    }
    if(op==='volume'&&a.target&&!['all','voice','music'].includes(a.target))bad('Unknown volume target.');
  }
  return data;
}