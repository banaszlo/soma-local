/* node --test tests/reader.mjs after generating the fictional test studies. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import { readStudies } from '../src/lib/reader.js'
import { dicom } from '../src/vendor/reader/deps.js'

const base = new URL('./fixtures/', import.meta.url)
const contents = name => readFile(new URL(name,base))
const input = blob => new File([blob],'secret-name')
const fixture = async name=>input(await contents(name))
const edge = name=>fixture('edges/'+name)
const series = r=>r.studies[0].series[0]
const one = r=>series(r).frames[0]
const source = await contents('folder/MR000029')
const templates = dicom.parseDicom(new Uint8Array(source)).elements
function revise(values, bytes=source) {
  const elements=dicom.parseDicom(new Uint8Array(bytes)).elements
  let data=Buffer.from(bytes)
  for(const [tag,value] of Object.entries(values).sort(([a],[b])=>elements[b].dataOffset-elements[a].dataOffset)) {
    const {length,dataOffset,vr}=elements[tag]
    const payload = typeof value==='string' ? Buffer.from(value.padEnd(value.length+value.length%2,vr==='UI'?'\0':' ')) : value
    data.writeUInt16LE(payload.length, dataOffset-2)
    data = Buffer.concat([data.subarray(0,dataOffset),payload,data.subarray(dataOffset+length)])
  }
  return data
}

test('ZIP, physical order, dates, output metadata and exact pixels',async()=>{
  const progress=[]
  const result=await readStudies([await fixture('all.zip')],p=>progress.push(p))
  assert.equal(result.skipped,0)
  assert.deepEqual(result.issues,[])
  assert.deepEqual(result.studies.map(s=>s.date),['2022-05-04','2024-05-04','2026-05-04'])
  assert.deepEqual(progress[0],{done:0,total:144})
  assert.deepEqual(progress.at(-1),{done:144,total:144})
  assert.equal(new Set(result.studies.map(s=>s.id)).size,3)
  for (const study of result.studies) {
    const [s]=study.series
    assert.deepEqual([s.plane,s.number,s.sequence,s.cols,s.rows,s.frames.length,s.regular,s.calibrated],
      ['Axial',1,'T2',240,240,48,true,true])
    assert.deepEqual(s.spacing,[1,1])
    assert.ok(Math.abs(s.step-3.6)<1e-5)
    assert.equal(s.frames[0].center,1200)
    assert.equal(s.frames[0].width,2400)
    assert.ok(s.frames[0].pixels instanceof Uint16Array)
    assert.equal(s.frames[0].pixels.buffer.byteLength,240*240*2)
  }
  const metadata=JSON.stringify(result,(key,v)=>key==='pixels'?undefined:v)
  assert.doesNotMatch(metadata,/2\.25\.|secret|phantom|\.zip/i)
  assert.deepEqual(Buffer.from(result.studies.at(-1).series[0].frames[24].pixels.buffer),source.subarray(templates.x7fe00010.dataOffset))
})
test('folder entries, non-images, duplicate suppression and fresh sessions',async()=>{
  const list=await readdir(new URL('folder/',base))
  const files=await Promise.all(list.reverse().map(f=>fixture('folder/'+f)))
  const result=await readStudies([...files,input(source)])
  assert.equal(result.skipped,3)
  assert.equal(series(result).frames.length,48)
  assert.ok(series(result).regular)
  assert.deepEqual(series(result).frames[24].pixels,one(await readStudies([input(source)])).pixels)
  assert.equal(series(await readStudies([await edge('other.dcm')])).frames.length,1)
})
test('implicit VR, inversion, 12-bit signed samples and rescale',async()=>{
  const inverted=one(await readStudies([await edge('inverse.dcm')]))
  assert.ok(inverted.inverted)
  const implicit=one(await readStudies([await edge('implicit.dcm')]))
  assert.ok(!implicit.inverted)
  assert.deepEqual(implicit.pixels,inverted.pixels)
  const signed=one(await readStudies([await edge('signed.dcm')]))
  assert.deepEqual([...signed.pixels],[-4196,-102,-98,3994])
})
test('different studies at one date stay separate, irregular spacing disables volume',async()=>{
  const pair=await readStudies([input(source),await edge('implicit.dcm')])
  assert.equal(pair.studies.length,2)
  assert.equal(pair.studies[0].date,pair.studies[1].date)
  const stack=await Promise.all(['MR000010','MR000029','MR000019'].map(f=>fixture('folder/'+f)))
  const broken=await readStudies(stack)
  assert.equal(series(broken).frames.length,3)
  assert.ok(!series(broken).regular)
})
test('mismatched patient IDs, names or dates of birth block the complete selection',async()=>{
  const alternate=await edge('other.dcm')
  for (const files of [
    [input(source),alternate],
    [alternate,input(source)],
    [input(revise({x00100010:'PHANTOM^A'})),input(revise({x00100010:'PHANTOM^B'}))],
    [input(revise({x00100030:'20000101'})),input(revise({x00100030:'20000102'}))],
  ]) {
    const result=await readStudies(files)
    assert.equal(result.studies.length,0)
    assert.match(result.issues[0],/conflicting/)
    assert.doesNotMatch(JSON.stringify(result),/PHANTOM|200001|secret/)
  }
  const incomplete=await readStudies([input(revise({x00100020:''}))])
  assert.equal(incomplete.studies.length,1)
  assert.match(incomplete.issues[0],/incomplete/)
})
test('ignore private free text, omit invalid dates, block non-MR and damaged pixel metadata',async()=>{
  const result=await readStudies([input(revise({x0008103e:'PRIVATE-NAME-123',x00080020:'20260230'}))])
  assert.equal(result.studies[0].date,'')
  assert.equal(series(result).sequence,'')
  assert.doesNotMatch(series(result).label,/PRIVATE/)
  for(const data of [
    revise({x00080060:'CT'}),revise({x00280100:Buffer.from([32,0])}),
    revise({x00280102:Buffer.from([16,0])}),revise({x0020000d:''}),
  ]) assert.equal((await readStudies([input(data)])).studies.length,0)
})
test('unreadable, missing, empty, unsupported and truncated inputs fail with nonidentifying messages', async()=>{
  const inaccessible={slice(){throw new Error('EACCES secret-name')}}
  const denied={size:200,slice(){return new Blob()},async arrayBuffer(){throw new Error('EACCES secret-name')}}
  for (const files of [undefined,[],[null],[inaccessible],[denied],
    ...await Promise.all(['empty.bin','invalid.dcm','truncated.dcm','bad.zip','unsupported.dcm'].map(async name=>[await edge(name)]))]) {
    const result=await readStudies(files)
    assert.equal(result.studies.length,0)
    assert.ok(result.issues[0])
    assert.doesNotMatch(JSON.stringify(result),/EACCES|secret/)
  }
})
test('CRC mismatch aborts archive, even with earlier good images', async()=>{
  const data=await contents('2024.zip')
  const central=data.indexOf(Buffer.from([0x50,0x4b,1,2]))
  assert.ok(central>0)
  data[central+16]^=1
  const result=await readStudies([input(source),input(data)])
  assert.equal(result.studies.length,0)
  assert.match(result.issues[0],/ZIP/)
})
test('bound item count, total bytes, declared entry sizes, and directory reads', async()=>{
  const large={size:64*1024**2,slice(){return new Blob()},async arrayBuffer(){return new ArrayBuffer(0)}}
  const badDirectory=await contents('2022.zip')
  badDirectory.writeUInt32LE(64*1024**2,badDirectory.length-10)
  const tooLarge=await contents('2022.zip')
  tooLarge.writeUInt32LE(128*1024**2,tooLarge.indexOf(Buffer.from([0x50,0x4b,1,2]))+24)
  for(const files of [new Array(20001).fill(large),Array(33).fill(large),[input(badDirectory)]]) {
    const result=await readStudies(files)
    assert.equal(result.studies.length,0)
    assert.match(result.issues[0],/limit/)
  }
  const partial=await readStudies([input(tooLarge)])
  assert.equal(series(partial).frames.length,47)
  assert.match(partial.issues[0],/64 MiB/)
})
test('8-bit and non-enhanced multiframe images keep independent pixel buffers',async()=>{
  const eight=revise({x00280100:Buffer.from([8,0]),x00280101:Buffer.from([8,0]),x00280102:Buffer.from([7,0])})
  // Add NumberOfFrames immediately before the Rows element.
  const insert=templates.x00280010.dataOffset-8
  const frames=Buffer.from([0x28,0,8,0,0x49,0x53,2,0,0x32,0x20])
  const data=Buffer.concat([eight.subarray(0,insert),frames,eight.subarray(insert)])
  const result=series(await readStudies([input(data)]))
  assert.equal(result.frames.length,2)
  assert.ok(!result.regular)
  assert.ok(result.frames[0].pixels instanceof Uint8Array)
  assert.equal(result.frames[1].pixels.length,240*240)
  assert.notEqual(result.frames[0].pixels.buffer,result.frames[1].pixels.buffer)
  assert.deepEqual(Buffer.from(result.frames[1].pixels),source.subarray(-240*240))
})
test('explicit big-endian metadata and samples',async()=>{
  const bytes=revise({x00020010:'1.2.840.10008.1.2.2'})
  for(const [tag,e] of Object.entries(templates)) {
    if(tag.startsWith('x0002'))continue
    const end=e.dataOffset, start=end-(e.vr==='OW'?12:8)
    bytes.subarray(start,start+4).swap16()
    if (e.vr==='OW') bytes.subarray(end-4,end).swap32()
    else bytes.subarray(end-2,end).swap16()
    if (e.vr==='OW'||e.vr==='US') bytes.subarray(end,end+e.length).swap16()
  }
  const big=await readStudies([input(bytes)])
  assert.deepEqual(big.issues,[])
  assert.equal(big.studies.length,1)
  assert.deepEqual(one(big).pixels,one(await readStudies([input(source)])).pixels)
})
test('ID differences across institutions require matching name and birth date',async()=>{
  const a=revise({x00100010:'PHANTOM^A',x00100030:'20000101'})
  const b=revise({x00100010:'PHANTOM^A',x00100030:'20000101'},await contents('edges/other.dcm'))
  assert.equal((await readStudies([input(a),input(b)])).studies.length,2)
  assert.equal((await readStudies([input(a),await edge('other.dcm')])).studies.length,0)
})
test('a failed source cannot shift a saved study or series ID when adding a scan',async()=>{
  const earlier=await fixture('2022.zip'),latest=await fixture('2026.zip')
  const original=await readStudies([earlier,latest])
  const refreshed=await readStudies([null,latest,await fixture('2024.zip')])
  assert.equal(refreshed.studies[1].date,'2026-05-04')
  assert.equal(refreshed.studies[1].id,original.studies[1].id)
  assert.equal(refreshed.studies[1].series[0].id,original.studies[1].series[0].id)
  assert.ok(!refreshed.studies.some(s=>s.id===original.studies[0].id))
})
