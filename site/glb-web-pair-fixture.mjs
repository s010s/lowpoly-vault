import assert from 'node:assert/strict';
const EXT='EXT_meshopt_compression';
const f32=values=>{const b=Buffer.alloc(values.length*4);values.forEach((v,i)=>b.writeFloatLE(v,i*4));return b;};
const u16=values=>{const b=Buffer.alloc(values.length*2);values.forEach((v,i)=>b.writeUInt16LE(v,i*2));return b;};
const b64=s=>Buffer.from(s,'base64');
// Synthetic arrays encoded through meshopt v0 ATTR and v1 INDICES sequence.
const source=[f32([0,0,0,1,0,0,0,1,0]),u16([0,2,1]),Buffer.from([1]),f32([.125,.25,.375]),b64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPgUbL4DwACCgFmeGgpMwAAAABJRU5ErkJggg=='),f32([0,6]),f32([-.25,.75])];
const encoded=new Map([
 [0,{data:b64('oAAAATwAAAD//wE8AAAAfn0AAAEMAAAA/wEMAAAAfgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='),mode:'ATTRIBUTES',count:3,stride:12}],
 [1,{data:b64('0QAIAgAAAAA='),mode:'INDICES',count:3,stride:2}],
 [3,{data:b64('oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPgAAgD4AAMA+'),mode:'ATTRIBUTES',count:1,stride:12}],
 [5,{data:b64('oAAAATAAAAB/ATAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='),mode:'ATTRIBUTES',count:2,stride:4}],
 [6,{data:b64('oAAAATAAAAB/ATAAAAD9AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgL4='),mode:'ATTRIBUTES',count:2,stride:4}],
]);
function layout(items){let p=0;const tails=[],offsets=[];for(const b of items){offsets.push(p);tails.push(b);p+=b.length;const pad=(4-p%4)%4;tails.push(Buffer.alloc(pad));p+=pad;}return {bytes:Buffer.concat(tails),offsets};}
export function fixture(){
 const r=layout(source), w=layout(source.map((b,i)=>encoded.get(i)?.data??b));
 const rv=source.map((b,i)=>({buffer:0,byteOffset:r.offsets[i],byteLength:b.length,...(i===0?{target:34962}:i===1?{target:34963}:{})}));
 const raw={json:{asset:{version:'2.0',generator:'synthetic-web-pair-test'},buffers:[{byteLength:r.bytes.length}],bufferViews:rv,
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:1,componentType:5123,count:3,type:'SCALAR'},
   {componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[.125,.25,.375],sparse:{count:1,indices:{bufferView:2,componentType:5121},values:{bufferView:3}}},
   {bufferView:5,componentType:5126,count:2,type:'SCALAR',min:[0],max:[6]},{bufferView:6,componentType:5126,count:2,type:'SCALAR'}],
  images:[{bufferView:4,mimeType:'image/png'}],extensionsUsed:['KHR_materials_specular'],
  materials:[{pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:.8},extensions:{KHR_materials_specular:{specularFactor:.23}}}],
  meshes:[{weights:[0],primitives:[{attributes:{POSITION:0},indices:1,targets:[{POSITION:2}],material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0,
  animations:[{name:'Idle',samplers:[{input:3,output:4,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:0,path:'weights'}}]}]},bin:r.bytes};
 const web={json:structuredClone(raw.json),bin:w.bytes};
 web.json.buffers=[{byteLength:w.bytes.length},{byteLength:r.bytes.length,extensions:{[EXT]:{fallback:true}}}];
 web.json.extensionsUsed.push(EXT);web.json.extensionsRequired=[EXT];
 web.json.bufferViews.forEach((v,i)=>{const e=encoded.get(i);if(e){v.buffer=1;v.extensions={[EXT]:{buffer:0,byteOffset:w.offsets[i],byteLength:e.data.length,byteStride:e.stride,count:e.count,mode:e.mode,filter:'NONE'}};}else v.byteOffset=w.offsets[i];});
 return {raw,web};
}
export function pack({json,bin},jsonText=JSON.stringify(json)){
 const j=Buffer.from(jsonText,'utf8'), padded=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);
 assert.equal(bin.length%4,0);const h=Buffer.alloc(20), bh=Buffer.alloc(8);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+padded.length+bin.length,8);h.writeUInt32LE(padded.length,12);h.write('JSON',16);bh.writeUInt32LE(bin.length,0);bh.write('BIN\0',4);return Buffer.concat([h,padded,bh,bin]);
}
