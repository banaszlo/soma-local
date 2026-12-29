import {createVolume} from './lib/volume.js'
import * as atlas from './lib/map.js'
import {asset} from './lib/asset.js'
import {readStudies} from './lib/reader.js'
import {encodeMap,decodeMap} from './lib/notes.js'
import {sweep} from './sweep.js'
import {initial,paint,fit,clamp,windowFor} from './lib/pixels.js'

const $=(s,el=document)=>el.querySelector(s), all=(s,el=document)=>[...el.querySelectorAll(s)]
const paths={
 scan:'M3 9V5q0-2 2-2h4 M15 3h4q2 0 2 2v4 M21 15v4q0 2-2 2h-4 M9 21H5q-2 0-2-2v-4 M2 12h20 M7 9V7h10v2 M7 15v2h10v-2',
 cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
 compare:'M3 4h7v16H3z M14 4h7v16h-7z',play:'M6 3.8 20 12 6 20z',pause:'M8 5v14 M16 5v14',
 lock:'M6 10V8a6 6 0 0 1 12 0v2M4 10h16v11H4zM12 14v3',
 folder:'M2 5h8l2 3h10v12H2z',file:'M5 3h9l5 5v13H5z M13 3v6h6 M9 13h6 M9 17h4',
 disc:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M11 5q-5 1-6 6 M19 13q-1 5-6 6',
 arrow:'M20 12H4 M11 5l-7 7 7 7',next:'M4 12h16 M13 5l7 7-7 7',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6 M12 7v.5',
 link:'M10 13q3 3 6 0l4-4a4.25 4.25 0 0 0-6-6l-2 2 M14 11q-3-3-6 0l-4 4a4.25 4.25 0 0 0 6 6l2-2',
 reset:'M4 4v6h6 M4 10a8.6 8.6 0 1 1 1.5 8',settings:'M4 7h3m4 0h9M4 17h9m4 0h3M7 5h4v4H7zM13 15h4v4h-4z',
 layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
 plus:'M4 12h16 M12 4v16',minus:'M4 12h16',close:'M5 5l14 14 M19 5 5 19',
 bookmark:'M6 3h12v18l-6-4-6 4z'
}
const icon=id=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="'+(id==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(id==='pause'?4:1.75)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'
const icons=el=>all('[data-icon]',el).forEach(n=>n.innerHTML=icon(n.dataset.icon))
const pressed=(button,on)=>button.setAttribute('aria-pressed',String(on))
function range(input,n){
 input.value=n
 input.style.setProperty('--pos',(n-input.min)/((+input.max-input.min)||1)*100+'%')
}
icons(document)
all('.stack canvas').forEach((el,i)=>{
 el.width=el.height=360
 const ctx=el.getContext('2d')
 ctx.fillStyle='#07191d';ctx.fillRect(0,0,360,360)
 ctx.drawImage(sweep(.34+.037*i),0,0,360,360)
})
const dialog=$('#dialog'), content=$('#content')
let cancelJob=null
function modal(title,markup){
 stopPlay()
 $('#dialog h2').textContent=title
 content.innerHTML=markup
 if(!dialog.open)dialog.showModal()
}
const dismiss=()=>{cancelJob?.();cancelJob=null;dialog.close();content.replaceChildren()}
$('#dismiss').onclick=dismiss
dialog.oncancel=e=>{e.preventDefault();dismiss()}
$('#about').onclick=()=>modal('Using Soma','<p>Open uncompressed grayscale MRI files from a DICOM folder or ZIP. Some compressed and enhanced scans cannot be read. For large discs, pick one or two series at a time.</p><p>Scans are processed in this tab. The viewer does not upload them or save them between sessions. Identifying text may be part of an image. Check before sharing screenshots.</p><p>Check that all studies belong to one person. Comparisons are not automatically aligned. The 3D view is an approximation from one series and can miss fine detail.</p><p>Soma does not read reports, detect findings or provide a diagnosis. Review the original study with a clinician.</p>')
let data=[],files=[],studyIndex=0,baseIndex=0,sample=false,mode='scan',linked=false,showPlane=true
let active=[],playTimer=0,notes=[],warnings=[],worker=null
const choices=new Map(),settings=new Map()
const seriesAt=i=>choices.get(data[i].id)
const stateFor=series=>{
 if(!settings.has(series.id))settings.set(series.id,initial(series))
 return settings.get(series.id)
}
function date(i){
 const d=data[i].date
 if(!d)return 'Undated study '+(i+1)
 const label=new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
 return data.filter(s=>s.date===d).length>1 ? label+' · '+(i+1) : label
}
function message(text=''){
 $('#message').textContent=text
 $('#message').hidden=!text
}
const filesButton=el=>{for(const b of all('[data-pick]',el))b.onclick=()=>$('#'+b.dataset.pick).click()}
filesButton(document)
$('#add').onclick=()=>{
 if(sample){clear();return}
 modal('Add another study','<p>Select MRI files for the same person. Existing scans will be read again together with the new files.</p><div class="row pick"><button class="solid" data-pick="files">Files or ZIP</button><button class="border" data-pick="folder">Folder</button></div>')
 filesButton(content)
}
for(const input of [$('#files'),$('#folder')])input.onchange=()=>{
 const items=[...input.files]
 input.value=''
 if(items.length)load(items)
}
function showFailure(reason){
 if(data.length)modal('Could not add study','<p></p><p>Your open studies are unchanged.</p>')
 const el=data.length?$('#content p'):$('#readError')
 el.hidden=false;el.textContent=reason
}
async function load(items,example=false){
 if(worker||cancelJob)return
 $('#readError').hidden=true
 modal('Opening studies','<p>Reading files on this device…</p><progress></progress><div class="row"><button id="cancel" class="border">Cancel</button></div>')
 $('#cancel').onclick=dismiss
 const controller=new AbortController()
 let blob
 cancelJob=()=>{controller.abort();worker?.terminate();worker=null;if(blob)URL.revokeObjectURL(blob)}
 const fail=reason=>{
  if(controller.signal.aborted)return
  dismiss();showFailure(reason)
 }
 try{
  if(example){
   $('p',content).textContent='Loading three fictional MRI studies…'
   items=[new File([await asset('example.zip',controller.signal)],'sample.zip')]
  }
  if(controller.signal.aborted)return
  const sources=example||sample?items:files.concat(items)
  const receive=event=>{
   if(controller.signal.aborted)return
   if(event.error)return fail('Unable to decode this selection. Try one uncompressed MRI series at a time.')
   if(!event.result){
    const progress=$('progress',content)
    progress.max=event.total||1;progress.value=event.done
    $('p',content).textContent='Reading '+event.done+' of '+event.total+' files on this device…'
    return
   }
   const {studies,issues,skipped}=event.result
   if(!studies.length)return fail(issues.join(' ')||'No supported MRI files found.')
   dismiss()
   // Only replace the previous view after the new selection has decoded.
   const saved=!sample&&!example?notes.map(n=>({...n,series:n.series.id,study:data[n.i].id})): []
   resetStudy()
   sample=example;data=studies;files=example?[]:sources
   studyIndex=data.length-1
   const largest=list=>list.reduce((best,s)=>!best||s.frames.length>best.frames.length?s:best,null)
   const main=largest(data[studyIndex].series)
   for(const study of data){
    const match=study.series.filter(s=>s.plane===main.plane&&s.sequence===main.sequence)
    choices.set(study.id,largest(match)||largest(study.series))
   }
   for(const n of saved){
    const i=data.findIndex(study=>study.id===n.study)
    const series=data[i]?.series.find(s=>s.id===n.series)
    if(series&&series.frames.length===n.length)notes.push({...n,i,series})
   }
   warnings=[...(skipped?[skipped+' file'+(skipped===1?'':'s')+' skipped.']:[]),...issues]
   $('#details').hidden=!warnings.length
   $('#details').textContent='Import details · '+skipped+' skipped'
   $('#start').hidden=$('#startActions').hidden=true
   $('#modes').hidden=$('#sessionActions').hidden=$('#desk').hidden=false
   document.body.classList.add('loaded')
   $('#session').textContent=sample?'Sample':'My MRI'
   $('#session').classList.toggle('sample',sample)
   $('#add').innerHTML=sample?'Open my MRI':icon('plus')+'Add study'
   mode=sample?'volume':'scan'
   refresh()
   if(issues.length)message(warnings.join(' '))
   window.scrollTo(0,0)
  }
  // WebKit can block workers from files opened by double click.
  if(document.getElementById('payload-example.zip')){
   const result=await readStudies(sources,receive,controller.signal)
   receive({result})
  }else{
   blob=URL.createObjectURL(new Blob([WORKER_SOURCE],{type:'text/javascript'}))
   worker=new Worker(blob,{type:'module'})
   worker.onerror=worker.onmessageerror=()=>fail('This browser could not read the study. Try a smaller series or a current browser.')
   worker.onmessage=e=>receive(e.data)
   worker.postMessage(sources)
  }
 }catch{fail(example?'Could not load the sample. Check your connection and try again.':'Could not access these files. Choose a folder or ZIP and try again.')}
}
$('#example').onclick=()=>load([],true)
$('#details').onclick=()=>{modal('Import details','<p></p>');$('p',content).textContent=warnings.join(' ')}
let volumeCanvas
function discardViews(){
 atlas.detach()
 for(const p of active){p.observer.disconnect();p.volume?.dispose()}
 if(volumeCanvas){
  volumeCanvas.onkeydown=null
  volumeCanvas.removeAttribute('aria-label')
  volumeCanvas.remove()
 }
 active=[];$('#panels').replaceChildren()
}
function resetStudy(){
 stopPlay();discardViews();volumeCanvas=null;choices.clear();settings.clear()
 data=[];files=[];studyIndex=baseIndex=0;notes=[];warnings=[];linked=false;showPlane=true
 for(const q of ['#bookmarks','#series','#base','#years','#ticks'])$(q).replaceChildren()
 message()
}
function clear(){
 dismiss();resetStudy()
 sample=false
 $('#start').hidden=$('#startActions').hidden=false
 $('#modes').hidden=$('#desk').hidden=$('#sessionActions').hidden=true
 $('#session').textContent='MRI viewer';$('#session').classList.remove('sample')
 $('#dates').removeAttribute('aria-valuetext')
 $('#dates').max=1;range($('#dates'),0)
 for(const q of ['#selected','#context','#numbers','#details','#count','#seriesCount'])$(q).textContent=''
 $('#readError').hidden=true
 document.body.classList.remove('loaded')
 window.scrollTo(0,0)
}
$('#clear').onclick=()=>{
 if(sample||!notes.length)return clear()
 modal('Close all studies?','<p>Your saved slices will also be cleared from this session. The files on your device stay unchanged.</p><div class="row"><button class="border">Cancel</button><button class="solid">Close all</button></div>')
 $('.border',content).onclick=dismiss;$('.solid',content).onclick=clear
}
window.addEventListener('pagehide',clear)
$('#writeMap').onclick=()=>{
 modal('Save a private map','<p>This file contains your labels, pin positions and fingerprints of the selected series. The images are excluded. Keep it outside the project in a private folder. You will need the same scans to reopen it.</p><div class="row"><button class="solid">Download map</button></div>')
 $('.solid',content).onclick=async e=>{
  e.currentTarget.disabled=true
  const session=data
  try{
   const bytes=await encodeMap(session,notes)
   if(session!==data||!dialog.open||!e.target.isConnected)return
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([bytes],{type:'application/json'}))
   a.download='my-map.soma.json'
   a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   dismiss()
  }catch{if(session===data&&e.target.isConnected)modal('Could not export','<p>Try the local Python launcher and a browser with Web Crypto support.</p>')}
 }
}
$('#readMap').onclick=()=>$('#pinFile').click()
$('#pinFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file||!data.length)return
 const session=data
 modal('Checking map','<p>Matching your pins to the open images…</p>')
 const pending=$('p',content)
 try{
  if(file.size>16*1024*1024)throw Error('Oversize')
  const restored=await decodeMap(await file.text(),session,atlas.regions)
  if(session!==data||!pending.isConnected)return
  const replace=()=>{
   if(session!==data)return
   dismiss();notes=restored;openNote(notes[0])
  }
  if(!notes.length)return replace()
  modal('Replace the current pins?','<p>The saved map matches these images. Loading it replaces the pins in this session.</p><div class="row"><button class="border">Cancel</button><button class="solid">Replace pins</button></div>')
  $('.border',content).onclick=dismiss;$('.solid',content).onclick=replace
 }catch{
  if(session===data&&pending.isConnected)modal('Could not load map','<p>Check that the map is readable and the same studies and series are open. Your current pins are unchanged.</p>')
 }
}

let dragDepth=0
const hasFiles=e=>e.dataTransfer.types.includes('Files')
window.addEventListener('dragover',e=>{if(hasFiles(e))e.preventDefault()})
window.addEventListener('dragenter',e=>{if(hasFiles(e)&&!dialog.open){dragDepth++;$('#drop').hidden=false}})
window.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;$('#drop').hidden=true}})
window.addEventListener('drop',async e=>{
 if(!hasFiles(e))return
 e.preventDefault();dragDepth=0;$('#drop').hidden=true
 if(dialog.open)return
 const entries=[...e.dataTransfer.items].map(it=>it.webkitGetAsEntry?.()).filter(Boolean)
 if(!entries.some(entry=>entry.isDirectory))return load([...e.dataTransfer.files])
 const items=[]
 async function visit(entry,depth){
  if(controller.signal.aborted)throw new Error("Cancelled")
  if(depth>32||items.length>=20000)throw Error('Limit')
  if(entry.isFile)items.push(await new Promise((ok,no)=>entry.file(ok,no)))
  else{
   const reader=entry.createReader()
   for(;;){
    const batch=await new Promise((ok,no)=>reader.readEntries(ok,no))
    if(!batch.length)break
    for(const child of batch)await visit(child,depth+1)
   }
  }
 }
 const controller=new AbortController()
 modal('Opening folder','<p>Checking the selected files…</p>')
 cancelJob=()=>controller.abort()
 try{
  for(const entry of entries)await visit(entry,0)
  if(controller.signal.aborted)return
  dismiss();load(items)
 }catch{
  if(controller.signal.aborted)return
  dismiss();showFailure('Folder inaccessible or too large. Try a smaller selection.')
 }
})
function stopPlay(){
 clearInterval(playTimer);playTimer=0
 $('#timelinePlay').innerHTML=icon('play')+'Play'
}
function select(i){
 studyIndex=i
 // A comparison always uses two distinct studies, with the older one on the left.
 if(studyIndex===baseIndex)baseIndex=i?0:data.length-1
 refresh()
}
$('#timelinePlay').onclick=()=>{
 if(playTimer)return stopPlay()
 if(studyIndex===data.length-1)select(0)
 $('#timelinePlay').innerHTML=icon('pause')+'Pause'
 playTimer=setInterval(()=>{
  select(studyIndex+1)
  if(studyIndex===data.length-1)stopPlay()
 },2100)
}
$('#dates').oninput=e=>{stopPlay();select(+e.target.value)}
$('#base').onchange=e=>{stopPlay();baseIndex=+e.target.value;refresh()}
function timeline(){
 const n=data.length
 $('#count').textContent=n+(n===1?' study':' studies')
 $('#selected').textContent=date(studyIndex)
 $('#timelinePlay').hidden=$('#dateControl').hidden=$('#years').hidden=n===1
 $('#baseLabel').hidden=mode!=='compare'
 const rangeEl=$('#dates')
 rangeEl.max=n-1;range(rangeEl,studyIndex)
 rangeEl.setAttribute('aria-valuetext',date(studyIndex))
 for(const id of ['#base','#years','#ticks'])$(id).replaceChildren()
 if(n===1)return
 data.forEach((s,i)=>{
  if(i!==studyIndex)$('#base').add(new Option(date(i),i,false,i===baseIndex))
  const tick=document.createElement('i')
  tick.className=studyIndex===i?'active':''
  tick.style.left=100*i/(n-1)+'%'
  $('#ticks').append(tick)
  const b=document.createElement('button')
  b.textContent=s.date&&data.filter(st=>st.date.slice(0,4)===s.date.slice(0,4)).length===1?s.date.slice(0,4):date(i)
  b.title=date(i);pressed(b,i===studyIndex)
  b.onclick=()=>{stopPlay();select(i)}
  $('#years').append(b)
 })
 const current=$('#years [aria-pressed=true]')
 const host=$('#years')
 host.scrollLeft+=current.getBoundingClientRect().x-host.getBoundingClientRect().x-(host.clientWidth-current.clientWidth)/2
}
function seriesLabel(study,s){
 const matches=study.series.filter(it=>it.label===s.label)
 return s.label+(matches.length>1?' · Set '+(matches.indexOf(s)+1):'')
}
function chooseSeries(i,s){
 stopPlay();choices.set(data[i].id,s)
 refresh()
}
function seriesList(){
 const study=data[studyIndex],box=$('#series')
 box.replaceChildren()
 $('#seriesCount').textContent=study.series.length+' available'
 const thumb=document.createElement('canvas')
 for(const s of study.series){
  const btn=document.createElement('button')
  btn.className='seriesRow';pressed(btn,s===seriesAt(studyIndex))
  btn.innerHTML='<canvas aria-hidden="true"></canvas><span><b></b><small></small></span>'
  $('b',btn).textContent=seriesLabel(study,s)
  $('small',btn).textContent=s.frames.length+(s.frames.length===1?' slice':' slices')+' · '+s.cols+' × '+s.rows
  btn.onclick=()=>chooseSeries(studyIndex,s)
  box.append(btn)
  const canvas=$('canvas',btn),state=initial(s)
  paint(thumb,s,state);fit(canvas,thumb,s,state)
 }
}
function openNote(n){
 stopPlay();mode=n.region?'map':'scan';choices.set(data[n.i].id,n.series)
 stateFor(n.series).index=n.index;select(n.i)
 if(innerWidth<=880)window.scrollTo(0,0)
}
function bookmarks(){
 const host=$('#bookmarks')
 $('#writeMap').disabled=!notes.length
 host.replaceChildren()
 for(const n of notes){
  const b=document.createElement('button')
  b.className='mark';b.innerHTML=icon('bookmark')+'<span><b></b><small></small></span>'
  const place=date(n.i)+' · Slice '+(n.index+1)
  $('b',b).textContent=n.label||n.region||place
  $('small',b).textContent=n.region?[n.region,place].join(' · '):seriesLabel(data[n.i],n.series)
  b.onclick=()=>openNote(n)
  host.append(b)
 }
}
const isSaved=(s,v)=>notes.findIndex(n=>n.series===s&&n.index===v.index)
function makePane(i){
 const s=seriesAt(i),v=stateFor(s),study=data[i],count=s.frames.length
 const el=$('#pane').content.firstElementChild.cloneNode(true)
 icons(el);$('#panels').append(el)
 const source=document.createElement('canvas'),box=$('.image',el)
 let canvas=$('.scan',el)
 if(mode==='volume'){
  // Keep one graphics context while scrubbing across years.
  volumeCanvas ||= document.createElement('canvas')
  canvas.replaceWith(volumeCanvas)
  canvas=volumeCanvas
  canvas.tabIndex=0
 }
 const control=$('input',el),selector=$('.choice',el),save=$('.save',el)
 const title=date(i)
 $('.caption strong',el).textContent=title
 $('.caption span',el).textContent=mode==='volume'?'3D reconstruction':mode==='compare'?(i===studyIndex?'Selected study':'Comparison study'):mode==='map'?'Manual location':'Original slices'
 for(const [j,item] of study.series.entries())selector.add(new Option(seriesLabel(study,item),j,false,item===s))
 selector.disabled=study.series.length===1
 selector.onchange=()=>chooseSeries(i,study.series[+selector.value])
 control.max=count;control.disabled=count===1
 control.setAttribute('aria-label','Slice · '+title)
 canvas.setAttribute('aria-label',title+' · '+s.label)
 let volume=null,mini
 if(mode==='volume'){
  canvas.className='volume'
  volume=createVolume(canvas,s,{...windowFor(s,v),showPlane})
  const small=document.createElement('div')
  small.className='preview3';mini=document.createElement('canvas')
  small.append(mini);box.append(small)
 }
 const form=mode==='map'?atlas.controls(el):null
 let rect,point=null,previous=-1
 const resize=()=>{
  rect=fit(mini||canvas,source,s,mini?{zoom:1,x:0,y:0}:v)
  if(!rect||mini||!point)return
  const ctx=canvas.getContext('2d')
  ctx.save()
  ctx.translate(rect.left+point.x*rect.width,rect.top+point.y*rect.height)
  ctx.scale(rect.dpr,rect.dpr)
  ctx.beginPath();ctx.arc(0,0,13,0,Math.PI*2)
  for(let n=0;n<4;n++){ctx.moveTo(9,0);ctx.lineTo(18,0);ctx.rotate(Math.PI/2)}
  ctx.lineWidth=4;ctx.strokeStyle='#00181dbb';ctx.stroke()
  ctx.lineWidth=2;ctx.strokeStyle='#62f0ff';ctx.stroke()
  ctx.restore()
 }
 function draw(){
  const note=notes[isSaved(s,v)]
  if(previous!==v.index){
   previous=v.index
   point=note?.point||null
   if(form){
    form.region.value=note?.region||''
    form.label.value=note?.label||''
    form.apply.disabled=!form.region.value
   }
  }
  if(form){
   form.apply.textContent=note?.region?'Update pin':'Pin slice'
   atlas.locations(notes.filter(n=>n.i===i),note,openNote)
  }
  paint(source,s,v);resize()
  volume?.update({...windowFor(s,v),showPlane})
  range(control,v.index+1)
  $('.corner',el).textContent=volume?'3D · '+s.plane:s.plane+' · '+Math.round(v.zoom*100)+'%'
  $('.num',el).textContent=v.index+1+' / '+count
  $('.prev',el).disabled=!v.index;$('.next',el).disabled=v.index===count-1
  const saved=isSaved(s,v)!==-1
  pressed(save,saved);save.setAttribute('aria-label',saved?'Remove saved slice':'Save slice')
  save.title=saved?'Remove saved slice':'Save this slice for the current session'
 }
 function jump(index){
  stopPlay()
  v.index=clamp(index,0,count-1);draw()
  if(mode==='compare'&&linked&&count>1){
   for(const panel of active)if(panel.i!==i){
    panel.v.index=Math.round(v.index/(count-1)*(panel.s.frames.length-1))
    panel.draw()
   }
  }
 }
 control.oninput=()=>jump(+control.value-1)
 $('.prev',el).onclick=()=>jump(v.index-1)
 $('.next',el).onclick=()=>jump(v.index+1)
 save.onclick=()=>{
  stopPlay()
  const at=isSaved(s,v)
  if(at>=0){notes.splice(at,1);previous=-1}
  else notes.push({i,index:v.index,series:s,length:count})
  bookmarks();draw()
 }
 if(form){
  form.region.onchange=()=>{form.apply.disabled=!form.region.value}
  form.apply.onclick=()=>{
   if(!form.region.value)return
   const at=isSaved(s,v)
   const note={i,index:v.index,series:s,length:count,point,region:form.region.value,label:form.label.value.trim()}
   if(at>=0)notes[at]=note
   else notes.push(note)
   bookmarks();draw()
  }
  let start
  canvas.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]})
  canvas.addEventListener('pointerup',e=>{
   if(!rect||!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return
   const bounds=canvas.getBoundingClientRect()
   const x=((e.clientX-bounds.left)*canvas.width/bounds.width-rect.left)/rect.width
   const y=((e.clientY-bounds.top)*canvas.height/bounds.height-rect.top)/rect.height
   if(x<0||x>1||y<0||y>1)return
   point=point&&Math.hypot((x-point.x)*rect.width,(y-point.y)*rect.height)<16*rect.dpr?null:{x,y}
   resize()
  })
 }
 function zoom(factor){
  if(volume)return factor?volume.zoom(factor):volume.reset()
  v.zoom=factor?clamp(v.zoom*factor,1,7):1
  if(v.zoom===1)v.x=v.y=0
  draw()
 }
 for(const button of all('[data-zoom]',el))button.onclick=()=>zoom({fit:0,in:1.28,out:1/1.28}[button.dataset.zoom])
 if(!volume){
  canvas.addEventListener('wheel',e=>{
   e.preventDefault()
   if(e.ctrlKey||e.metaKey)zoom(Math.exp(-e.deltaY*.008))
   else jump(v.index+Math.sign(e.deltaY))
  },{passive:false})
  const pointers=new Map()
  const separation=()=>{const [a,b]=[...pointers.values()];return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  canvas.onpointerdown=e=>{
   stopPlay();canvas.setPointerCapture(e.pointerId)
   pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  }
  canvas.onlostpointercapture=e=>pointers.delete(e.pointerId)
  canvas.onpointermove=e=>{
   const prev=pointers.get(e.pointerId)
   if(!prev)return
   const gap=pointers.size===2?separation():null
   const dx=e.clientX-prev.x,dy=e.clientY-prev.y
   if(!gap&&v.zoom===1&&Math.abs(dy)<8)return
   pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
   if(gap)zoom(separation()/gap)
   else if(v.zoom===1)jump(v.index+Math.sign(dy))
   else{
    v.x=clamp(v.x+dx/canvas.clientWidth,-.48,.48)
    v.y=clamp(v.y+dy/canvas.clientHeight,-.48,.48)
    resize()
   }
  }
  if(!form)canvas.ondblclick=()=>zoom(v.zoom===1?2:0)
 }
 canvas.onkeydown=e=>{
  if(['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault();jump(v.index+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1))
  }
 }
 const observer=new ResizeObserver(resize);observer.observe(mini||canvas)
 draw()
 return {el,i,s,v,observer,volume,draw}
}
function refresh(){
 discardViews();message()
 const s=seriesAt(studyIndex)
 if(mode==='volume'&&(!s.regular||s.frames.length<3)){
  mode='scan'
  message('This series needs at least three evenly spaced slices with position data for 3D. Showing the available 2D slices.')
 }
 const order=mode==='compare'?[baseIndex,studyIndex].sort((a,b)=>a-b):[studyIndex]
 const other=mode==='compare'?seriesAt(baseIndex):null
 const linkOK=mode==='compare'&&other?.plane===s.plane&&s.plane!=='Unknown'&&s.frames.length>1&&other.frames.length>1
 if(!linkOK)linked=false
 if(linked)stateFor(other).index=Math.round(stateFor(s).index/(s.frames.length-1)*(other.frames.length-1))
 for(const button of all('#modes button'))pressed(button,button.dataset.mode===mode)
 $('#desk').dataset.mode=mode
 $('#sync').hidden=mode!=='compare';$('#sync').disabled=!linkOK
 $('#showPlane').hidden=mode!=='volume'
 pressed($('#sync'),linked);pressed($('#showPlane'),showPlane)
 $('#hint').textContent={scan:'Scroll for slices · Double-click to zoom',volume:'Drag to rotate · Scroll to zoom',compare:''}[mode]
 $('#numbers').textContent=mode==='compare'?'':s.cols+' × '+s.rows+(s.regular?' · '+Number(s.step.toFixed(2))+' mm apart':'')
 $('#context').textContent=mode==='compare'?(linked?'Linked by relative slice position only. Check both images.':'Independent slices. Images are not automatically aligned.'):mode==='volume'?'One series · 3D appearance depends on image brightness.':s.calibrated?'Original image orientation · Zoom to pan':'Pixel spacing unknown · Displayed with square pixels'
 if(mode==='map'){
  $('#hint').textContent='Drag the model to rotate'
  $('#context').textContent='Pins link slices to the illustration by hand. No automatic alignment.'
  $('#numbers').textContent=''
  atlas.attach($('#panels'))
 }
 for(const i of order){
  try{active.push(makePane(i))}
  catch(err){
   if(mode!=='volume')throw err
   mode='scan';refresh()
   message('3D is unavailable for this series or browser. The original slices are available in 2D.')
   return
  }
 }
 timeline();seriesList();bookmarks()
}
for(const button of all('[data-mode]'))button.onclick=()=>{
 stopPlay()
 if(button.dataset.mode==='compare'&&data.length<2){
  modal('Compare two studies','<p>Open another MRI study for the same person to compare two dates side by side.</p><div class="row"><button class="solid">Add study</button></div>')
  $('.solid',content).onclick=()=>$('#add').click()
  return
 }
 mode=button.dataset.mode
 if(mode==='compare'&&studyIndex===baseIndex)baseIndex=studyIndex===0?data.length-1:0
 refresh()
}
$('#sync').onclick=()=>{
 linked=!linked
 refresh()
}
$('#showPlane').onclick=()=>{
 showPlane=!showPlane;pressed($('#showPlane'),showPlane)
 for(const p of active)p.draw()
}
$('#reset').onclick=()=>{
 for(const p of active){Object.assign(p.v,initial(p.s));p.volume?.reset();p.draw()}
}
$('#adjust').onclick=()=>{
 modal('Image adjustments','<p>Changes apply only to the current view.</p>')
 for(const panel of active){
  const wrapper=document.createElement('section')
  wrapper.innerHTML='<h3></h3><label>Brightness<input type="range" min="-100" max="100" step="1"></label><label>Contrast<input type="range" min="10" max="350" step="1"></label><div class="row"><button class="border">Invert</button><button class="border">Restore</button></div>'
  $('h3',wrapper).textContent=date(panel.i)
  const [level,contrast]=all('input',wrapper),[invert,restore]=all('button',wrapper)
  const state=panel.v
  function reflect(){range(level,-state.level*100);range(contrast,state.contrast*100);pressed(invert,state.negative)}
  level.oninput=()=>{state.level=-level.value/100;reflect();panel.draw()}
  contrast.oninput=()=>{state.contrast=+contrast.value/100;reflect();panel.draw()}
  invert.onclick=()=>{state.negative=!state.negative;reflect();panel.draw()}
  restore.onclick=()=>{state.negative=false;state.level=0;state.contrast=1;reflect();panel.draw()}
  reflect();content.append(wrapper)
 }
}

if(location.hash==='#sample')load([],true)
window.addEventListener('hashchange',()=>{
 if(location.hash==='#sample'&&!data.length&&!dialog.open)load([],true)
})
