/* Local MR import. Do not copy raw metadata, filenames, headers or pixel buffers
   with attached headers to the UI. Identifiers only live for this read. */
import { dicom, ZipReader, BlobReader } from '../vendor/reader/deps.js'

const MiB = 1024 ** 2
const maxFiles = 20000, maxFileBytes = 64 * MiB, maxInputBytes = 2048 * MiB
const maxPixelBytes = 384 * MiB
const tooLarge = 'This selection exceeds the memory limit. Open a single series or split the exam locally with tools/prepare.'
const wrongPatient = 'The studies have conflicting patient details. Open one person’s studies at a time.'
const missingIdentity = 'Patient details are incomplete. Check that the selected studies belong to one person.'
const noData = 'No supported MR images found. Choose an MRI folder, DICOM files or a ZIP archive.'
const brokenZip = 'A ZIP archive could not be verified. Extract the archive and select its folder.'
const damaged = 'An MR image is incomplete or invalid and was skipped.'
const unreadable = 'Some files could not be read. Check access and select the files again.'
const unsupported = 'Some MR files use unsupported image encoding. Try an uncompressed DICOM export or tools/prepare for lossless JPEG 2000.'
const syntaxBase = '1.2.840.10008.1.2'
const nativeSyntax = new Set([syntaxBase, syntaxBase + '.1', syntaxBase + '.2'])

class Stop extends Error {}
function check(ok) { if (!ok) throw new Error(damaged) }
function bounded(ok) { if (!ok) throw new Stop(tooLarge) }
const genericError = (reason, skipped) => ({ studies: [], skipped, issues: [reason] })

// Read the archive as a Blob, one entry at a time. Also cap the central directory
// before zip.js can request a large allocation from an invalid directory header.
class LocalZip extends BlobReader {
  async readUint8Array(offset, length) {
    bounded(Number.isSafeInteger(length) && length >= 0 && length <= 16 * MiB)
    return super.readUint8Array(offset, length)
  }
}
async function archive(file, left) {
  const zip = new ZipReader(new LocalZip(file), { useWebWorkers: false, checkSignature: true })
  const inputs = []
  let count = 0
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      bounded(++count <= left)
      if (entry.directory) continue
      const size = entry.uncompressedSize
      if (entry.encrypted || ![0, 8].includes(entry.compressionMethod)) throw new Stop(brokenZip)
      bounded(Number.isSafeInteger(size) && size >= 0)
      inputs.push({ size, async bytes() {
        const data = new Uint8Array(size)
        let offset = 0
        await entry.getData(new WritableStream({
          write(chunk) {
            data.set(chunk, offset)
            offset += chunk.length
          },
        }))
        if (offset !== size) throw new Stop(brokenZip)
        return data
      } })
    }
    return inputs
  } catch (error) {
    if (error instanceof Stop) throw error
    throw new Stop(brokenZip)
  } finally { await zip.close() }
}

const norm = v => Math.hypot(...v)
const dot = (a,b) => a.reduce((s,n,i) => s + n*b[i], 0)
const distance = (a,b) => norm(a.map((x,i) => x-b[i]))
function normal(dir) {
  if (!dir) return null
  const x = dir.slice(0,3), y = dir.slice(3)
  if (Math.abs(norm(x)-1) > .001 || Math.abs(norm(y)-1) > .001 || Math.abs(dot(x,y)) > .001) return null
  const [a,b,c,d,e,f] = dir
  const z = [b*f-c*e, c*d-a*f, a*e-b*d]
  return z.map(v => v / norm(z))
}
function view(n) {
  if (!n) return 'Unknown'
  const axis = n.findIndex(x => Math.abs(x) > .97)
  return ['Sagittal','Coronal','Axial'][axis] || 'Oblique'
}
function text(ds,tag) {
  const e = ds.elements[tag]
  if (!e?.length) return ''
  check(e.length <= 512 && e.dataOffset + e.length <= ds.byteArray.length)
  return ds.string(tag)?.trim() || ''
}
function number(ds,tag,fallback) {
  const first = text(ds,tag).split('\\')[0].trim()
  if (!first) return fallback
  const result = Number(first)
  check(Number.isFinite(result))
  return result
}
function vector(ds,tag,size) {
  const fields = text(ds,tag).split('\\')
  return fields.length === size && fields.every(s=>s.trim() && Number.isFinite(+s)) ? fields.map(Number) : null
}
function isoDate(raw) {
  const iso = raw.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return ''
  const time = Date.parse(iso)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === iso ? iso : ''
}
function uid(ds,tag) {
  const value = text(ds,tag)
  check(value.length <= 64 && /^\d+(?:\.\d+)+$/.test(value))
  return value
}
// A description can contain personal details. Return only recognized, fixed
// sequence names. Never infer sequence from brightness or use it for alignment.
function sequenceName(ds) {
  const description = text(ds,'x0008103e').toUpperCase().replace(/[^A-Z0-9]+/g,' ')
  const types = ['FLAIR','STIR','DWI','ADC','SWI','MRCP','MPRAGE','PD','T1','T2']
  return types.find(type=>description.split(' ').some(word=>
    word===type || (['T1','T2'].includes(type) && (word===type+'W'||word===type+'WI'))
  )) || ''
}
function samePerson(previous, next) {
  for (const key of ['name','birth']) {
    if (previous[key] && next[key] && previous[key] !== next[key]) throw new Stop(wrongPatient)
  }
  if (previous.id && next.id && previous.id !== next.id &&
      !(previous.name && previous.birth && next.name && next.birth)) throw new Stop(wrongPatient)
  for (const key of ['id','name','birth']) previous[key] ||= next[key]
}

// Preserve the stored sample sign, including e.g. 12-bit samples in 16-bit words.
// Copy into a new buffer per frame so no header data leaves the worker.
function unpack(frame, encoding) {
  const { count, bits, stored, high, signed, little, slope, intercept, center, width, inverted } = encoding
  const type = (slope !== 1 || intercept !== 0) ? Float32Array :
    bits === 8 ? (signed ? Int8Array : Uint8Array) : (signed ? Int16Array : Uint16Array)
  const pixels = new type(count), mask = (1 << stored) - 1
  const sign = 1 << (stored-1), shift = high-stored+1
  let low = Infinity, peak = -Infinity
  for (let i=0; i<count; i++) {
    const raw = bits === 8 ? frame.getUint8(i) : frame.getUint16(2*i,little)
    let value = (raw >>> shift) & mask
    if (signed && (value & sign)) value -= 1 << stored
    pixels[i] = value * slope + intercept
    if (pixels[i] < low) low = pixels[i]
    if (pixels[i] > peak) peak = pixels[i]
  }
  check(Number.isFinite(low) && Number.isFinite(peak))
  if (width > 0 && Number.isFinite(center)) return { pixels, center, width, inverted }
  return { pixels, center:(low+peak)/2, width:Math.max(1,peak-low), inverted }
}

function inspect(bytes, state, origin) {
  if (bytes.length < 132 || bytes[128] !== 68 || bytes[129] !== 73 || bytes[130] !== 67 || bytes[131] !== 77) return false
  const ds = dicom.parseDicom(bytes, { untilTag: 'x7fe00010', inflater() { throw new Error(unsupported) } })
  if (text(ds,'x00080060') !== 'MR') return false
  const syntax = text(ds,'x00020010')
  const photo = text(ds,'x00280004')
  const bits = ds.uint16('x00280100'), stored = ds.uint16('x00280101'), high = ds.uint16('x00280102')
  const representation = ds.uint16('x00280103')
  if (!nativeSyntax.has(syntax) || !['MONOCHROME1','MONOCHROME2'].includes(photo) ||
      ![8,16].includes(bits) || ds.uint16('x00280002') !== 1 || ds.elements.x00283000) throw new Error(unsupported)
  check(stored > 0 && high >= stored-1 && high < bits && [0,1].includes(representation))
  const rows = ds.uint16('x00280010'), cols = ds.uint16('x00280011'), count = rows*cols
  const frameCount = number(ds,'x00280008',1)
  check(rows > 0 && cols > 0 && rows <= 4096 && cols <= 4096)
  check(Number.isInteger(frameCount) && frameCount >= 1)
  const image = ds.elements.x7fe00010
  const frameBytes = count * bits/8, length = frameBytes * frameCount
  check(image && image.length === length + length%2 && image.dataOffset + image.length <= bytes.length)
  const study = uid(ds,'x0020000d'), series = uid(ds,'x0020000e'), instance = uid(ds,'x00080018')
  const identity = {
    id:text(ds,'x00100020').toUpperCase(),
    name:text(ds,'x00100010').replace(/[\s^]+/g,' ').trim().toUpperCase(),
    birth:isoDate(text(ds,'x00100030')),
  }
  samePerson(state.subject, identity)
  if (!identity.id && !(identity.name && identity.birth)) state.issues.add(missingIdentity)
  if (state.seen.has(instance)) return false
  const slope = number(ds,'x00281053',1), intercept = number(ds,'x00281052',0)
  check(slope !== 0)
  bounded(state.pixels + count*frameCount*(slope !== 1 || intercept !== 0 ? 4 : bits/8) <= maxPixelBytes)
  bounded(state.frames + frameCount <= maxFiles)
  const encoding = {
    count, bits, stored, high, slope, intercept, signed:representation===1,
    inverted:photo==='MONOCHROME1', little:syntax!==syntaxBase+'.2',
    center:number(ds,'x00281050',NaN), width:number(ds,'x00281051',NaN),
  }
  // An enhanced MR object can change calibration and geometry by frame.
  // Never apply one slice's spatial information or calibration to the rest.
  if (ds.elements.x52009229 || ds.elements.x52009230) throw new Error(unsupported)
  const direction = vector(ds,'x00200037',6)
  const n = normal(direction), plane = view(n)
  const pos = frameCount === 1 ? vector(ds,'x00200032',3) : null
  const order = number(ds,'x00200013',0), num = number(ds,'x00200011',0)
  const spacing = vector(ds,'x00280030',2)
  const step = Math.abs(number(ds,'x00180088',number(ds,'x00180050',1))) || 1
  const date = isoDate(text(ds,'x00080020'))
  // Never display free text from DICOM headers. Group echoes, time points and
  // orientations separately so localizers do not form spurious volumes.
  const key = JSON.stringify([study,series,text(ds,'x00200052'),text(ds,'x00180086'),
    text(ds,'x00200100'),rows,cols,photo,direction?.map(x=>+x.toFixed(3))])
  let bucket = state.buckets.get(key)
  if (!bucket) {
    bucket = { origin,study,date,number:num,sequence:sequenceName(ds),plane,rows,cols,spacing,step,n,items:[] }
    state.buckets.set(key,bucket)
  }
  if (!bucket.date) bucket.date=date
  check(!date || date===bucket.date)
  for (let i=0;i<frameCount;i++) {
    const start = bytes.byteOffset + image.dataOffset + frameBytes*i
    const frame = unpack(new DataView(bytes.buffer,start,frameBytes),encoding)
    state.pixels += frame.pixels.byteLength
    state.frames++
    bucket.items.push({pos,spacing,order:order+i,frame})
  }
  state.seen.add(instance)
  return true
}

function finalize(bucket, id) {
  const {number,sequence,plane,rows,cols,items,n,spacing} = bucket
  const spatial = n && items.every(q=>q.pos)
  const calibrated = spacing && spacing.every(x=>x>0 && x<=100) &&
    items.every(q=>q.spacing && distance(q.spacing,spacing)<.001)
  if (spatial) items.sort((a,b)=>dot(a.pos,n)-dot(b.pos,n) || a.order-b.order)
  else items.sort((a,b)=>a.order-b.order)
  let step = bucket.step, regular = false
  if (spatial && calibrated && items.length>=3) {
    const first = items[0].pos, last = items.at(-1).pos
    const dz = (dot(last,n)-dot(first,n))/(items.length-1)
    if (dz > .01 && dz < 100) {
      step = dz
      regular = items.every(({pos},i)=>distance(pos,first.map((base,j)=>base+i*dz*n[j])) < Math.min(.25,dz*.05))
    }
  }
  const label = [plane==='Unknown'?'MR':plane,sequence].filter(Boolean).join(' ') + ' · Series '+number
  return {id,number,label,sequence,plane,rows,cols,
    spacing:calibrated ? spacing : [1,1], calibrated:!!calibrated,step,regular,frames:items.map(x=>x.frame)}
}

function organize(buckets) {
  const byStudy = new Map()
  for (const bucket of buckets.values()) {
    // The viewer appends files when adding an exam. IDs refer to the first
    // source slot so failed reads cannot transfer a note to the next study.
    if (!byStudy.has(bucket.study)) byStudy.set(bucket.study,{id:'study-'+bucket.origin,date:bucket.date,series:[]})
    const study = byStudy.get(bucket.study)
    study.date ||= bucket.date
    if (bucket.items.length) study.series.push(finalize(bucket,'series-'+bucket.origin))
  }
  const studies = [...byStudy.values()].filter(s=>s.series.length)
  for (const study of studies) study.series.sort((a,b)=>a.number-b.number)
  return studies.sort((a,b)=>(a.date || '9999').localeCompare(b.date || '9999'))
}

export async function readStudies(files,onProgress=()=>{},signal) {
  const inputs = []
  const state = {subject:{},seen:new Set(),issues:new Set(),buckets:new Map(),frames:0,pixels:0}
  let skipped = 0, bytes = 0
  try {
    if (!files?.length) return genericError(noData,0)
    bounded(files.length <= maxFiles)
    for (let slot=0;slot<files.length;slot++) {
      signal?.throwIfAborted()
      const file = files[slot]
      try {
        const start = new Uint8Array(await file.slice(0,4).arrayBuffer())
        if (start[0]===80 && start[1]===75 &&
            ((start[2]===3 && start[3]===4) || (start[2]===5 && start[3]===6))) {
          bounded(file.size<=maxInputBytes)
          const entries = await archive(file,maxFiles-inputs.length)
          entries.forEach((entry,i)=>inputs.push({...entry,origin:slot+'-'+i}))
        } else inputs.push({size:file.size,bytes:async()=>new Uint8Array(await file.arrayBuffer()),raw:true,origin:String(slot)})
      } catch (error) {
        if (error instanceof Stop) throw error
        skipped++
        state.issues.add(unreadable)
      }
      bounded(inputs.length <= maxFiles)
    }
    const total = inputs.length
    onProgress({done:0,total})
    for (let i=0;i<total;i++) {
      signal?.throwIfAborted()
      const input = inputs[i]
      if (!input.size || input.size>maxFileBytes) {
        if (input.size) state.issues.add('Files over 64 MiB were skipped. Select smaller single-frame images.')
        skipped++
      } else {
        bytes+=input.size
        bounded(bytes<=maxInputBytes)
        let data
        try { data = await input.bytes() }
        catch (error) {
          if (error instanceof Stop) throw error
          if (!input.raw) throw new Stop(brokenZip)
          state.issues.add(unreadable)
        }
        try {
          if (!data || !inspect(data,state,input.origin)) skipped++
        } catch (error) {
          if (error instanceof Stop) throw error
          skipped++
          state.issues.add(error?.message === unsupported ? unsupported : damaged)
        }
      }
      if (i%10===9 || i+1===total) onProgress({done:i+1,total})
    }
    const studies = organize(state.buckets)
    if (!studies.length && !state.issues.size) state.issues.add(noData)
    return {studies,skipped,issues:[...state.issues]}
  } catch (error) {
    if (!(error instanceof Stop)) throw error
    return genericError(error.message, Math.max(files.length,inputs.length))
  }
}
