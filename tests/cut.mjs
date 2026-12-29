import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {makeCut} from '../src/cut.js'

test('all 294 display planes intersect the mannequin and the abdomen excludes detached arms',async()=>{
 const model=await readFile(new URL('../src/mannequin.bin',import.meta.url))
 assert.equal(model.readUInt32LE(0),0)
 const n=model.readUInt32LE(4),m=model.readUInt32LE(8),start=model.byteOffset+12
 const position=Float32Array.from(new Int16Array(model.buffer,start,3*n),p=>p/16)
 const faces=new Uint16Array(model.buffer,start+6*n,3*m)
 const section=makeCut({attributes:{position:{array:position}},index:{array:faces}})
 const page=await readFile(new URL('../Example Atlas.html',import.meta.url),'utf8')
 const {overview}=JSON.parse(page.split('id="case">')[1].split('</script>')[0])
 assert.equal(overview.length,294)
 for(const [i,l] of overview.entries()){
  const y=Math.min(1796,Math.max(14,1800*(1-l.level)))
  const rings=section(y)
  assert(rings.length,'missing section '+i)
  for(const ring of rings){
   assert(ring.length>=3)
   for(const [x,z] of ring)assert(Math.abs(x)<360&&Math.abs(z)<240)
  }
  if(i===111){
   assert.equal(rings.length,1)
   const xs=rings[0].map(p=>p[0])
   assert(Math.min(...xs)>-145&&Math.max(...xs)<145)
  }
  if(i===215)assert.equal(rings.length,2)
 }
})
