// A map contains user-written labels and local fingerprints. Treat it as private.
// Only restore onto the same displayed study and ordered pixel arrays.
const ids=new WeakMap()
const digest=async bytes=>{
 const hash=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
async function key(study,s){
 if(ids.has(s))return ids.get(s)
 const sig=[study.date,s.number,s.plane,s.rows,s.cols,s.spacing,s.step]
 for(const f of s.frames)sig.push(await digest(f.pixels))
 const id=await digest(new TextEncoder().encode(JSON.stringify(sig)))
 ids.set(s,id)
 return id
}
export async function encodeMap(data,notes){
 const pins=[]
 for(const n of notes){
  pins.push({series:await key(data[n.i],n.series),index:n.index,
   label:n.label||'',region:n.region||'',point:n.point||null})
 }
 return JSON.stringify({format:'soma-map-v1',pins})
}
export async function decodeMap(text,data,regions){
 const map=JSON.parse(text)
 if(map?.format!=='soma-map-v1'||!Array.isArray(map.pins)||!map.pins.length||map.pins.length>20000)throw Error('Invalid map')
 const matches=new Map(),restored=[],seen=new Set()
 for(const [i,study] of data.entries())for(const s of study.series){
  const id=await key(study,s)
  matches.set(id,matches.has(id)?null:{i,series:s})
 }
 for(const {series:id,index,label,region,point} of map.pins){
  const m=matches.get(id)
  if(!m||!Number.isInteger(index)||index<0||index>=m.series.frames.length||seen.has(id+':'+index))throw Error('No unique match')
  if(typeof label!=='string'||label.length>60||typeof region!=='string'||(region&&!Object.hasOwn(regions,region)))throw Error('Invalid pin')
  if(point!==null&&(!region||![point.x,point.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw Error('Invalid pointer')
  seen.add(id+':'+index)
  restored.push({...m,index,length:m.series.frames.length,label,region,point:point&&{x:point.x,y:point.y}})
 }
 return restored
}
