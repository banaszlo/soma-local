import {scene} from './scene.js'
import {guide} from './guide.js'
const $=id=>document.getElementById(id)
const data=JSON.parse($('case').textContent)
if(data.reference)guide(data)
else{
const {series,findings,dates}=data
const status={reported_change:'Change cited',single_report:'One report',also_reported:'Mentioned again',uncertain:'Uncertain'}
const order=Object.keys(status)
findings.sort((a,b)=>order.indexOf(a.change)-order.indexOf(b.change))
let active=findings[0],compare=false,model=null
const days=[...new Set(series.map(s=>s.date).filter(Boolean))].sort()
if(series.some(s=>!s.date))days.push('')
const date=d=>d?new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Undated'
const text=(el,t)=>{el.textContent=t;return el}
const add=(el,tag,t)=>el.appendChild(text(document.createElement(tag),t))
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
function action(parent,t,fn,on){
 const b=add(parent,'button',t);b.onclick=fn
 if(on!==undefined)pressed(b,on)
 return b
}
function picked(day){
 const ref=active.history.find(h=>h.series&&dates[h.report]===day)
 return series.find(s=>s.id===ref?.series)||series.find(s=>s.date===day)
}
function reference(s){
 return active.history.find(h=>h.series===s.id)
}
function choices(el,pairs,v){
 el.replaceChildren()
 for(const [key,label] of pairs)el.add(new Option(label,key))
 el.value=v;el.disabled=pairs.length===1
}
function pane(container,main){
 const find=k=>container.querySelector('.'+k)
 container.append($('slice').content.cloneNode(true))
 const slider=container.querySelector('input'), box=find('lightbox'), tag=find('tag')
 const select=find('studyDate'),seq=find('series')
 const state={s:null,k:1}
 let request=0
 function move(n){
   const s=state.s,k=Math.max(1,Math.min(s.images.length,n))
   slider.value=state.k=k
   const ref=reference(s),hit=ref?.slice===k
   find('prev').disabled=k===1;find('next').disabled=k===s.images.length
   find('jump').hidden=!ref;find('jump').disabled=hit
   text(find('counter'),'Slice '+k+' / '+s.images.length)
   text(tag,hit?'Report reference':s.instances[k-1]!=null?'Image '+s.instances[k-1]:'Browsing')
   tag.classList.toggle('link',hit)
   const id=++request,img=new Image()
   img.alt='Preview · '+date(s.date)+' · Slice '+k
   img.onload=()=>{
     if(id!==request)return
     if(s.affine){
       const length=i=>Math.hypot(...s.affine.slice(0,3).map(row=>row[i]))
       const ratio=s.shape[2]*length(2)/(s.shape[1]*length(1))
       img.style.aspectRatio=String(ratio)
       img.style.objectFit='fill'
       const fit=()=>{
         if(!box.clientHeight)return
         const width=Math.min(box.clientWidth,box.clientHeight*ratio)
         img.style.width=width+'px';img.style.height=width/ratio+'px'
       }
       observer.disconnect();observer=new ResizeObserver(fit);observer.observe(box);fit()
     }
     box.querySelector('img').replaceWith(img)
     if(main&&!compare)model?.move(img,k-1)
   }
   img.src='data:image/jpeg;base64,'+s.images[k-1]
   if(main){
     context()
     for(const b of $('evidence').querySelectorAll('button'))pressed(b,b.dataset.series===s.id&&hit)
   }
 }
 let observer=new ResizeObserver(()=>{})
 function load(s,n){
   state.s=s
   choices(select,(main?days:days.filter(d=>d&&d!==current.s.date)).map(d=>[d,date(d)]),s.date)
   choices(seq,series.filter(x=>x.date===s.date).map(x=>[x.id,[x.id,x.plane,x.description].join(' · ')]),s.id)
   slider.max=s.images.length
   if(main)renderModel()
   move(n??reference(s)?.slice??Math.floor(s.images.length/2)+1)
 }
 select.onchange=()=>main?go(picked(select.value)):load(picked(select.value))
 seq.onchange=()=>{const s=series.find(s=>s.id===seq.value);main?go(s):load(s)}
 slider.oninput=()=>move(+slider.value)
 find('prev').onclick=()=>move(state.k-1)
 find('next').onclick=()=>move(state.k+1)
 find('jump').onclick=()=>move(reference(state.s).slice)
 container.querySelector('.lightbox').onwheel=e=>{e.preventDefault();move(state.k+Math.sign(e.deltaY))}
 return Object.assign(state,{load})
}
const current=pane($('current'),true),earlier=pane($('earlier'),false)
const meshes=$('layers')
function renderModel(){
 model?.clean()
 if(compare)return
 const s=current.s
 meshes.replaceChildren()
 let reason=''
 if(!s.affine||!s.surfaces.length)reason='No reliable 3D surface for this series. The slices remain available.'
 else{
   try{
     if(!model)model=scene($('surface'))
     const stacks=series.filter(x=>x!==s&&s.frame_group&&x.frame_group===s.frame_group&&s.date&&s.date===x.date&&x.surfaces.length)
     function display(join){
       meshes.replaceChildren()
       const layers=model.show(s,join?stacks:[])
       for(const {obj,label} of layers){
         const btn=action(meshes,label,()=>{obj.visible=!obj.visible;pressed(btn,obj.visible);model.draw()},true)
       }
       if(stacks.length)action(meshes,'Same frame · '+(stacks.length+1),()=>{
         display(!join)
         const img=$('current').querySelector('img')
         if(img.complete&&img.naturalWidth)model.move(img,current.k-1)
       },join)
     }
     display(false)
   }catch{reason='3D needs WebGL 2. Use the image previews on this device.'}
 }
 $('surface').hidden=$('rotate').hidden=Boolean(reason)
 text($('noMesh'),reason).hidden=!reason
}
function context(){
 const s=current.s,hit=reference(s)?.slice===current.k
 text($('context'),compare?'Independent previews · Check dates, anatomy and orientation. Images are not automatically aligned.':
   hit?'Report slice · The citation points to this image. Verify the exact location in the original.':
   'Browsing the scan · This slice has no direct reference for the selected topic.')
}
function reports(){
 const host=$('topics');host.replaceChildren()
 text($('total'),findings.length+(findings.length===1?' topic':' topics'))
 for(const f of findings){
   const b=action(host,f.title,()=>{active=f;focusTopic()},f===active)
   add(b,'small',status[f.change])
 }
 text($('category'),active.region+' · '+status[active.change])
 text($('topic'),active.title)
 text($('summary'),active.summary)
 const out=$('evidence');out.replaceChildren()
 for(const ref of [...active.history].reverse()){
   const el=add(out,'div','');el.className='entry'
   add(el,'b',date(dates[ref.report])+' · '+ref.report)
   add(el,'p','“'+ref.quote+'”')
   if(ref===active.history.at(-1)&&active.change_quote)add(el,'p','“'+active.change_quote+'”').className='comparison'
   if(ref.series){
     const s=series.find(s=>s.id===ref.series)
     const btn=action(el,'Open '+s.id+' · Slice '+ref.slice,()=>{
       compare=false;go(s)
       if(matchMedia('(max-width:920px)').matches)$('current').scrollIntoView({block:'center'})
     },current.s===s&&current.k===ref.slice)
     btn.dataset.series=s.id
   }else add(el,'small','Report only · No verified image link')
 }
}
function go(s,k){
 if(!s.date||days.filter(Boolean).length<2)compare=false
 $('compare').disabled=!s.date||days.filter(Boolean).length<2
 pressed($('anatomy'),!compare);pressed($('compare'),compare)
 $('model').hidden=compare;$('earlier').hidden=!compare
 current.load(s,k)
 if(compare){
   const linked=active.history.filter(h=>h.series&&dates[h.report]!==s.date)
   const preferred=linked.filter(h=>dates[h.report]<s.date).at(-1)||linked[0]
   const day=preferred?dates[preferred.report]:days.filter(d=>d&&d<s.date).at(-1)||days.find(d=>d&&d!==s.date)
   earlier.load(picked(day))
 }
 text($('heading'),compare?'Compare exams':date(s.date))
 $('timeline').replaceChildren()
 for(const d of days)action($('timeline'),date(d),()=>go(picked(d)),d===s.date)
 reports()
}
function focusTopic(){
 const refs=active.history.filter(r=>r.series)
 const link=refs.at(-1)
 if(!link||refs.length<2)compare=false
 go(link?series.find(s=>s.id===link.series):picked(dates[active.history.at(-1).report])||series.at(-1))
}
text($('status'),data.synthetic?'SYNTHETIC EXAMPLE':'PRIVATE ATLAS · AI DRAFT')
text($('disclosure'),data.synthetic?'Generated test object · Prewritten report review':'AI summary of supplied reports · Keep this file private')
text($('review'),'Coverage · '+series.length+' / '+data.seriesCount+' series')
$('review').onclick=()=>{
 const el=$('details');el.replaceChildren()
 for(const t of [
   data.synthetic?'The insert is a mathematical shape. This example uses a prepared answer.':'The AI draft is based on written reports. It can miss or misstate information.',
   'Showing '+series.length+' of '+data.seriesCount+' readable series. '+Object.keys(dates).length+' reports supplied. Dates on reports come from filenames.',
   '3D boundaries approximate signal. Coloured outlines come from supplied masks. Even a shared coordinate frame does not guarantee alignment.',
   'A report reference uses the series and image numbers. Image numbering can differ across viewers. Unlinked topics show no specific slice.',
   'These are compressed display previews. Open the originals for detail. Verify every summary and link before relying on it.',
   ...data.warnings
 ])add(el,'p',t)
 document.querySelector('dialog').showModal()
}
$('close').onclick=()=>document.querySelector('dialog').close()
$('compare').disabled=days.filter(Boolean).length<2
guide(data,{
 leave(){model?.clean();$('compare').disabled=days.filter(Boolean).length<2},
 open(pair,topic,level){
   if(topic)active=topic
   compare=pair
   if(!pair&&level)go(series.find(s=>s.id===level.series),level.slice)
   else if(pair)go(picked(days.filter(Boolean).at(-1)))
   else focusTopic()
 },
 topic(f,ref){
   active=f;compare=false
   go(series.find(s=>s.id===ref.series)||picked(dates[ref.report])||series.at(-1),ref.slice)
 }
})
}
