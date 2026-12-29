import {createBody} from './body.js'
import {section,prepare} from './sections.js'
import {sweep} from './sweep.js'

const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)]
const paths={
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6 M12 7v.5',
 cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
 scan:'M3 9V5q0-2 2-2h4 M15 3h4q2 0 2 2v4 M21 15v4q0 2-2 2h-4 M9 21H5q-2 0-2-2v-4 M2 12h20 M7 9V7h10v2 M7 15v2h10v-2',
 pair:'M3 4h7v16H3z M14 4h7v16h-7z',play:'M6 3.8 20 12 6 20z',pause:'M8 5v14 M16 5v14',
 rotate:'M4 17c-4-3-1-8 8-8s12 5 8 8-12 3-14 1 M9 6l3 3-3 3 M12 15v6',
 reset:'M4 4v6h6 M4 10a8.6 8.6 0 1 1 1.5 8',expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
 layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',move:'M7 9l5-5 5 5 M7 15l5 5 5-5',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',back:'M21 12H3m7-7-7 7 7 7',down:'M5 9l7 7 7-7',
 target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M2 12h5 M17 12h5 M12 2v5 M12 17v5',
 plus:'M4 12h16 M12 4v16',minus:'M4 12h16',close:'M5 5l14 14 M19 5 5 19',
 history:'M3 4v6h6 M3 10a9 9 0 1 1 2.2 8 M12 7v5l4 2',download:'M12 2v13 M7 10l5 5 5-5 M4 16v4h16v-4'
}
const icon=id=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="'+(id==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(id==='pause'?4:1.75)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'
all('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon))
const years=[2018,2019,2020]
const studies={
 sinus:{name:'Sinus marker',site:'Maxillary sinus',sizes:[6,9,12],tags:['Baseline','+3 mm','+3 mm'],notes:[
 'The first illustration contains a 6 mm marker in the sinus.',
 'The same marker measures 9 mm, up from 6 mm in 2018.',
 'It now measures 12 mm. That’s 3 mm more than last year and twice its original diameter.']},
 gall:{name:'Abdominal marker',site:'Gallbladder wall',sizes:[null,4,4],tags:['Baseline','First shown','Unchanged'],notes:[
 'There is no marker in this illustration. Watch the lower wall as you move to 2019.',
 'A 4 mm marker was added to this illustration.',
 'The marker still measures 4 mm, the same as in 2019. It was first reported that year.']}
}
const measured=(k,y)=>studies[k].sizes[y]?studies[k].sizes[y]+' mm':'No marker'
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
let mode='body',year=2,organ='sinus',z=0,zoom=1,panX=0,panY=0,known=false
let earlier=0
let model,angle=.14,level=.34,texture,turning=!reduce,moving=false,playTimer=0
let drag=null,startTime=0,last=0,job=0
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
function position(el,[x,y]){
 el.style.left=(x*100)+'%';el.style.top=(y*100)+'%'
}
function setAngle(radians){
 angle=radians
 drawBody()
}
function drawBody(){
 if(!model||mode!=='body')return
 const coords=model.draw({angle,level,scan:texture})
 for(const k of ['sinus','gall'])position($('.pin[data-organ='+k+']'),coords[k])
 const bar=$('.levelRail'),line=$('.levelLine')
 const ratio=$('#figure').clientWidth/$('#figure').clientHeight
 const railX=clamp(.5+.295/ratio,.745,innerWidth<=800?.86:.82)
 bar.style.left=(railX*100)+'%'
 bar.style.setProperty('--pos',(level*100)+'%')
 const x=.5+.117/ratio
 position(line,[x,.05+.9*level]);line.style.width=(Math.max(0,railX-x)*100)+'%'
}
function setLevel(n){
 level=clamp(n,0,1)
 const i=Math.round(200*level)
 $('#level').value=i
 texture=sweep(level,true,year)
 $('#preview').getContext('2d').drawImage(sweep(level,false,year),0,0)
 const region=level<.13?'Head':level<.18?'Neck':level<.315?'Chest':level<.455?'Abdomen':level<.56?'Pelvis':level<.73?'Thighs':level<.79?'Knees':level<.96?'Calves':'Feet'
 $('#region').textContent=region
 $('#level').setAttribute('aria-valuetext',region+', section '+(i+1))
 $('#count').textContent=(i+1)+' / 201'
 drawBody()
}
function rotate(on){
 turning=on;pressed($('[data-action=rotate]'),on)
 if(on)animate()
}
function runSweep(on){
 moving=on;startTime=performance.now()
 const b=$('[data-action=sweep]');b.innerHTML=icon(on?'pause':'play');b.setAttribute('aria-label',(on?'Pause':'Play')+' slice sweep')
 if(on)animate()
}
function animate(){
 if(!job&&mode==='body'&&(moving||turning))job=requestAnimationFrame(t=>{
  job=0
  if(mode!=='body')return
  if(turning)angle+=(Math.min(t-last,50))*.000122
  last=t
  if(moving){const q=clamp((t-startTime)/7200,0,1);setLevel(.01+.98*q);if(q===1)runSweep(false)}
  else drawBody()
  animate()
 })
}
const yrBtn=()=> $('.asideHead button')
function play(on){
 clearInterval(playTimer);playTimer=0
 yrBtn().innerHTML=icon(on?'pause':'play')+(on?'Pause':'Play')
 if(!on)return
 if(year===2)setYear(0)
 playTimer=setInterval(()=>{setYear(year+1);if(year===2)play(false)},1750)
}
function row(k){
 const d=studies[k],label=d.sizes[year]?d.name:'Gallbladder'
 return '<button class="row" data-organ="'+k+'"><span class="thumb"><canvas width="170" height="170"></canvas></span><span class="name"><b>'+label+'</b><small>'+measured(k,year)+(year===2&&k==='gall'?' since 2019':' in '+years[year])+'</small><span class="pill '+(year&&k==='sinus'?'rise':'')+'">'+d.tags[year]+'</span></span>'+icon('right')+'</button>'
}
function overview(){
 const box=$('#findings')
 box.innerHTML='<h2>'+(year?'Changes since '+years[year-1]:'First scan')+'</h2>'+row('sinus')+
 (year===2?'<details '+(known?'open':'')+'><summary><span>Known <em>1</em></span><small>Gallbladder</small>'+icon('down')+'</summary>'+row('gall')+'</details>':row('gall'))+
 '<p class="shortcut">'+icon('history')+'<span>'+(year?'Select a marker to follow it across all three scans.':'This is the starting point for the next two scans.')+'</span></p>'
 const details=box.querySelector('details')
 if(details)details.ontoggle=()=>{if(details.isConnected)known=details.open}
}
function pairDates(){return year===2?[earlier,2]:year===1?[0,1]:[0,2]}
function detail(){
 const d=studies[organ],isPair=mode==='compare'
 const [a,b]=pairDates()
 const tag=isPair&&year===2&&a===0?(organ==='sinus'?'+6 mm vs 2018':'First seen in 2019'):d.tags[year]
 const note=isPair&&organ==='gall'&&a===0&&b===2?
   'No marker was drawn in 2018. The first 4 mm measurement was in 2019. It stayed at 4 mm in 2020.':
   isPair&&organ==='sinus'&&a===0&&b===2?'The diameter doubled from 6 mm in 2018 to 12 mm in 2020. The intermediate scan measured 9 mm.':d.notes[year]
 $('#detail').innerHTML='<div class="eyebrow">'+d.site+' · '+years[year]+'</div><h2>'+d.name+'</h2>'+
 '<div class="readout"><strong>'+measured(organ,year)+'</strong><span class="pill '+(organ==='sinus'&&year?'rise':'')+'">'+tag+'</span></div><p>'+note+'</p>'+
 '<div class="chart">'+years.map((v,i)=>'<button data-year="'+i+'">'+v+'<b>'+measured(organ,i)+'</b></button>').join('')+'</div>'+
 '<button class="action" data-action="'+(isPair?'scan':'compare')+'">'+icon(isPair?'scan':'pair')+(isPair?'Single scan':'Compare side by side')+'</button>'+
 '<div class="other"><div class="eyebrow">Other example</div>'+row(organ==='sinus'?'gall':'sinus')+'</div>'
}
function setYear(n){
 year=clamp(n,0,2)
 $('.stamp').textContent='June '+years[year]
 $('#years').value=year;$('#years').setAttribute('aria-valuetext','June '+years[year])
 $('.rail').style.setProperty('--pos',(year*50)+'%')
 all('.line i').forEach((el,i)=>el.classList.toggle('past',i<=year))
 if(mode==='body'){overview();setLevel(level)}
 else {detail();images()}
 all('[data-year]').forEach(b=>pressed(b,+b.dataset.year===year))
 all('.thumb canvas').forEach(cv=>paint(cv,cv.closest('button').dataset.organ,year,0,true))
}
function paint(cv,k,y,s,thumb=false){
 const q=section(k,y,s),ctx=cv.getContext('2d'),w=cv.width,h=cv.height
 const scale=thumb?1.32:zoom,dim=Math.min(w,h)*scale
 const ox=thumb?.5-q.x:panX,oy=thumb?.5-q.y:panY
 const l=(w-dim)/2+ox*dim,t=(h-dim)/2+oy*dim
 ctx.fillStyle='#030506';ctx.fillRect(0,0,w,h);ctx.drawImage(q.canvas,l,t,dim,dim)
 if(!q.r)return
 const x=l+q.x*dim,Y=t+q.y*dim,r=Math.max(.052,q.r+.021)*dim
 ctx.save();ctx.translate(x,Y)
 ctx.strokeStyle='#37e5fa';ctx.lineWidth=thumb?3:Math.max(2,dim*.004);ctx.shadowColor='#002f3b';ctx.shadowBlur=3
 for(let j=0;j<4;j++){
  ctx.beginPath();ctx.arc(0,0,r,.12,Math.PI/2-.12);ctx.stroke()
  ctx.beginPath();ctx.moveTo(r*.86,0);ctx.lineTo(r*1.17,0);ctx.stroke();ctx.rotate(Math.PI/2)
 }
 ctx.restore()
}
const miniBtn=(id,label)=>'<button data-action="'+id+'" aria-label="'+label+'">'+icon(id)+'</button>'
function paintPanes(){
 all('.frame canvas').forEach(cv=>{
  const {clientWidth:w,clientHeight:h}=cv
  if(!w||!h)return
  const ratio=Math.min(2,devicePixelRatio||1)
  if(cv.width!==Math.round(w*ratio)||cv.height!==Math.round(h*ratio)){cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio)}
  paint(cv,organ,+cv.dataset.scan,z)
 })
 $('#sliceText').textContent='Slice '+(z+6)+' of 11'
 $('#slice').value=z;$('#slice').style.setProperty('--fill',((z+5)*10)+'%')
 $('[data-action=prev]').disabled=z===-5;$('[data-action=next]').disabled=z===5
}
function images(){
 const pair=mode==='compare',list=pair?pairDates():[year]
 $('#reference').hidden=!pair||year!==2
 $('#base').value=earlier
 $('#panes').innerHTML=list.map((i,j)=>'<article class="pane"><div class="between"><strong>June '+years[i]+'</strong><span>'+(pair?(j?'Later scan':'Earlier scan'):(organ==='sinus'?'Coronal':'Axial'))+'</span></div>'+
 '<div class="frame"><canvas data-scan="'+i+'" aria-label="Synthetic '+studies[organ].site+' scan, '+years[i]+'"></canvas><div>'+miniBtn('minus','Zoom out')+miniBtn('plus','Zoom in')+miniBtn('reset','Reset zoom')+'</div></div>'+
 '<div class="foot"><span>'+studies[organ].site+'</span><b>'+(z===0?measured(organ,i):'Slice '+(z+6))+'</b></div></article>').join('')
 paintPanes()
}
function fit(){
 z=0;zoom=1;panX=panY=0
}
function go(next,k=organ){
 play(false);runSweep(false)
 if(k!==organ||mode!=='compare')earlier=k==='sinus'?0:1
 mode=next;organ=k;fit()
 document.body.dataset.mode=mode
 const body=mode==='body'
 $('#body').hidden=!body;$('#images').hidden=body;$('#findings').hidden=!body;$('#detail').hidden=body
 all('nav button').forEach(b=>pressed(b,b.dataset.action===mode))
 all('#organs button').forEach(b=>pressed(b,b.dataset.organ===k))
 if(body){drawBody();animate()}
 setYear(year)
 $('aside').scrollTop=0
 if(innerWidth<=800)window.scrollTo(0,0)
}
function modal(title,html,media=false){
 const el=$('#dialog')
 el.classList.toggle('media',media);el.querySelector('strong').textContent=title
 $('.contents').innerHTML=html;el.showModal()
}
$('#dialog').onclose=()=>$('.contents').replaceChildren()
function showSlice(){
 modal('Body section · June '+years[year],'<canvas width="512" height="512"></canvas><div class="transport"><div class="between"><b></b><small>Synthetic data</small></div><div class="slider"><input type="range" min="0" max="200" aria-label="Body slice" value="'+$('#level').value+'"></div></div>',true)
 const control=$('.contents input')
 control.oninput=()=>{
  setLevel(+control.value/200)
  $('.contents b').textContent=$('#region').textContent+' · '+$('#count').textContent
  $('.contents canvas').getContext('2d').drawImage($('#preview'),0,0)
  control.style.setProperty('--fill',level*100+'%')
 }
 control.oninput()
}
function adjust(scale){
 zoom=clamp(scale,1,4)
 if(zoom===1){panX=0;panY=0}
 else {
  const q=section(organ,year,0),d=.5-.5/zoom
  panX=clamp(.5-q.x,-d,d);panY=clamp(.5-q.y,-d,d)
 }
 paintPanes()
}
function step(n){
 z=clamp(n,-5,5)
 paintPanes()
 all('.foot b').forEach((el,j)=>el.textContent=z?'Slice '+(z+6):measured(organ,+all('.frame canvas')[j].dataset.scan))
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b)return
 const d=b.dataset
 if(d.year!==undefined){play(false);setYear(+d.year);return}
 if(d.organ)return go(mode==='body'?'scan':mode,d.organ)
 switch(d.action){
  case 'body':case 'scan':case 'compare':return go(d.action)
  case 'playYears':return play(!playTimer)
  case 'sweep':return runSweep(!moving)
  case 'rotate':return rotate(!turning)
  case 'reset':if(mode==='body'){angle=0;rotate(false);runSweep(false);setLevel(.34)}else adjust(1);return
  case 'origin':fit();return step(0)
  case 'minus':return adjust(zoom/1.28)
  case 'plus':return adjust(zoom*1.28)
  case 'prev':return step(z-1)
  case 'next':return step(z+1)
  case 'close':return $('#dialog').close()
  case 'info':return modal('About this demo','<p>All three studies are fictional. The body and MRI-style images were drawn by software. Choose Open my MRI to read your own files in a separate local viewer.</p><p>The 3D model is a guide to the simulated anatomy. Its pins open two illustrative examples. Your own scans use their original slices and a separate volume view. Drag the timeline to compare the same location in different years.</p><p>The measurements are part of the example. This demo cannot detect or diagnose a medical condition.</p>')
  case 'enlarge':play(false);runSweep(false);return showSlice()
 }
})
$('#level').oninput=e=>{runSweep(false);rotate(false);setLevel(e.target.value/200)}
$('#slice').oninput=e=>step(+e.target.value)
$('#base').onchange=e=>{earlier=+e.target.value;setYear(year)}
$('#years').oninput=e=>{play(false);setYear(+e.target.value)}
$('#model').onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){rotate(false);angle+=e.key==='ArrowRight'?.2:-.2;drawBody()}}
$('#panes').addEventListener('wheel',e=>{
 if(!e.target.matches('canvas'))return
 e.preventDefault()
 if(e.ctrlKey||e.metaKey)adjust(zoom*Math.exp(-e.deltaY*.01))
 else step(z+Math.sign(e.deltaY))
},{passive:false})
document.addEventListener('pointerdown',e=>{
 if(e.target.matches('#model,.frame canvas')){
  const body=e.target.id==='model'
  if(body)rotate(false)
  e.target.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,body,id:e.pointerId}
 }
})
document.addEventListener('pointermove',e=>{
 if(!drag||drag.id!==e.pointerId)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY
 if(drag.body)setAngle(angle+dx*.009)
 else{
  const side=Math.min(e.target.clientWidth,e.target.clientHeight)*zoom
  panX=clamp(panX+dx/side,-.42,.42);panY=clamp(panY+dy/side,-.42,.42);paintPanes()
 }
})
document.addEventListener('lostpointercapture',()=>drag=null)
document.addEventListener('keydown',e=>{
 if($('#dialog').open)return
 if(e.key==='Escape')go('body')
 if(e.target.closest('input,select,#model'))return
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){play(false);setYear(year+(e.key==='ArrowRight'?1:-1))}
})
new ResizeObserver(()=>mode==='body'?drawBody():paintPanes()).observe($('.view'))
go('body')
const modelReady=createBody($('#model')).catch(()=>{
 $('.tip').textContent='3D unavailable · Use the timeline or open a scan'
 return null
})
await prepare()
model=await modelReady
rotate(!!model&&turning);drawBody()
document.body.dataset.ready=model?'yes':'2d'
