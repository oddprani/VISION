// PNG is already compressed. Store the original bytes without a second deflate pass.
const table = Uint32Array.from({length:256}, (_,i)=>{
  for(let j=0;j<8;j++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
export class FrameArchive {
  files=[];
  file(name,data){
    const utf8=new TextEncoder();
    if(this.files.length>=65535)throw new Error('Too many PNGs for a ZIP file. Export a shorter range.');
    this.files.push([utf8.encode(name),typeof data==='string'?utf8.encode(data):data]);
  }
  async generateAsync(){
    const parts=[], index=[];
    let offset=0, bytes=0;
    for(const [name,data] of this.files){
      let crc=-1;
      for(let j=0;j<data.length;j++)crc=table[(crc^data[j])&255]^(crc>>>8);
      const header=new DataView(new ArrayBuffer(30));
      header.setUint32(0,0x04034b50,true);
      header.setUint16(4,20,true); header.setUint16(12,33,true);
      header.setUint32(14,~crc,true);
      header.setUint32(18,data.length,true); header.setUint32(22,data.length,true);
      header.setUint16(26,name.length,true);
      parts.push(header.buffer,name,data);
      const entry=new DataView(new ArrayBuffer(46));
      entry.setUint32(0,0x02014b50,true); entry.setUint16(4,20,true);
      new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4));
      entry.setUint32(42,offset,true);
      index.push(entry.buffer,name);
      offset+=30+name.length+data.length; bytes+=46+name.length;
    }
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);
    for(const i of [8,10])end.setUint16(i,this.files.length,true);
    end.setUint32(12,bytes,true); end.setUint32(16,offset,true);
    return new Blob([...parts,...index,end.buffer],{type:'application/zip'});
  }
}