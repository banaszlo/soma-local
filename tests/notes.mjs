import {test} from 'node:test'
import assert from 'node:assert/strict'
import {encodeMap,decodeMap} from '../src/lib/notes.js'
const series=(n=1)=>({number:1,plane:'Axial',rows:1,cols:1,spacing:[1,1],step:1,frames:[{pixels:new Uint16Array([n])}]})
const data=[{date:'2001-01-01',series:[series()]}]
const regions={Head:[0,0,0]}
const note={series:data[0].series[0],length:1,i:0,index:0,label:'<test>',region:'Head',point:{x:.5,y:.6}}
const raw=await encodeMap(data,[note])
test('only the note and fingerprints travel, even when study order changes',async()=>{
 assert.doesNotMatch(raw,/Axial|2001-01-01|pixels/)
 const reopened=[{date:'2002-01-01',series:[series()]},...data]
 assert.deepEqual(await decodeMap(raw,reopened,regions),[{...note,i:1}])
})
test('different images, dates and ambiguous series fail closed',async()=>{
 for(const d of [[],[{date:'2002-01-01',series:[series()]}],[{date:data[0].date,series:[series(3)]}],[...data,...data]]){
  await assert.rejects(decodeMap(raw,d,regions))
 }
})
test('malformed, incomplete or duplicated pins cannot be restored',async()=>{
 for(const input of ['',null,'broken','{}','[]',raw.slice(0,-1),await encodeMap(data,[note,note])])await assert.rejects(decodeMap(input,data,regions))
 for(const change of [{label:12},{point:{x:-2,y:1}},{index:1},{region:'constructor'}]){
  const obj=JSON.parse(raw);Object.assign(obj.pins[0],change)
  await assert.rejects(decodeMap(JSON.stringify(obj),data,regions))
 }
})
