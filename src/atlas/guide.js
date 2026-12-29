import {createBody} from '../body.js'

const $=id=>document.getElementById(id)
const text=(el,t)=>{el.textContent=t;return el}
const add=(el,tag,t='')=>el.appendChild(text(document.createElement(tag),t))
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
const glyphs={
 cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
 scan:'M8 3H4a1 1 0 0 0-1 1v4 M16 3h4a1 1 0 0 1 1 1v4 M3 16v4a1 1 0 0 0 1 1h4 M21 16v4a1 1 0 0 1-1 1h-4 M3 12h18 M7 9h10M7 15h10',
 columns:'M3 4h7v16H3z M14 4h7v16h-7z',plus:'M4 12h16M12 4v16',minus:'M4 12h16',
 rotate:'M9 15l3 3-3 3 M12 18C.5 18-2 8 9 7 M15 7c10 2 9 9 1 10 M12 3v10',
 reset:'M4 9a9 9 0 1 1 1 9 M4 3v6h6',expand:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M15 20h5v-5',
 grip:'M6 9l6-6 6 6 M6 15l6 6 6-6',play:'M7 4l12 8-12 8z',pause:'M8 5v14 M16 5v14',right:'M9 5l7 7-7 7',back:'M21 12H3m7-7-7 7 7 7'
}
function icon(el,name){
 el.innerHTML='<svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[name]+'"/></svg>'
}
const button=(parent,t,fn)=>{const b=add(parent,'button',t);b.onclick=fn;return b}
function option(parent,t,sub,img,fn){
 const b=button(parent,'',fn);b.className='entryButton'
 if(img){const i=add(b,'img');i.className='thumb';i.alt='';i.src=img}
 const caption=add(b,'span');add(caption,'b',t);add(caption,'small',sub)
 icon(add(b,'i'),'right')
 return b
}
function ymd(day){
 return day?new Date(day+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Undated'
}
const regions={
 'Head':[0,.042,72],'Neck':[0,.143,22],'Shoulders':[-192,.191,5],
 'Chest':[67,.251,63],'Abdomen':[-67,.353,38],'Pelvis':[36,.5,59],
 'Thighs':[-99,.63,14],'Knees':[102,.736,42],'Lower legs':[-109,.845,10],
 'Ankles':[105,.948,-9],'Feet':[-111,.981,78],
 'Right shoulder':[-193,.19,4],'Left shoulder':[193,.19,4],
 'Upper back':[0,.265,-58],'Lower back':[0,.414,-48],
 'Right arm':[-257,.368,0],'Left arm':[257,.368,0],
 'Right thigh':[-100,.63,10],'Left thigh':[100,.63,10],
 'Right knee':[-100,.736,24],'Left knee':[100,.736,24],
 'Right foot':[-110,.971,70],'Left foot':[110,.971,70]
}
// Approximate teaching landmarks on particular 256 px Visible Human previews.
// Never apply these coordinates to user images or to adjacent levels.
const landmarks={
 Head:[10,'Brain',[[100,130],[155,130]]],
 Shoulders:[60,'Shoulders',[[32,138],[224,138]]],
 Chest:[85,'Heart',[[140,116]]],
 Abdomen:[111,'Kidneys',[[96,149],[165,154]]],
 Knees:[215,'Knees',[[77,135],[182,135]]]
}
const picture=s=>'data:image/jpeg;base64,'+s
const nearest=(levels,v)=>levels.reduce((closest,l,i)=>Math.abs(l.level-v)<Math.abs(levels[closest].level-v)?i:closest,0)
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches

export function guide(data,callbacks={}){
 const reference=!!data.reference
 const levels=data.overview||[]
 const series=new Map(data.series.map(s=>[s.id,s]))
 const source=l=>series.get(l?.series)
 const available=levels.length>0
 const canvas=$('figure'),mini=$('axial'),rule=$('ruler'),grip=$('grip'),pins=$('pins'),leader=$('leader')
 const miniCtx=mini.getContext('2d')
 const plane=document.createElement('canvas'),ctx=plane.getContext('2d')
 const marks=[],buttons=new Map()
 for(const el of document.querySelectorAll('[data-glyph]'))icon(el,el.dataset.glyph)
 const cited=reference?undefined:data.findings.flatMap(f=>f.history.slice().reverse())
   .map(h=>levels.findIndex(l=>l.series===h.series&&l.slice===h.slice)).find(i=>i>=0)
 let index=reference?landmarks.Abdomen[0]:cited??Math.floor(levels.length/2),mode=1,angle=.23,zoom=1,spin=!reduced,tick=0,last=0,drag=null,playId=0
 let body,page='body',contrast=0,revision=0,ready=false,focus=null
 const state=()=>levels[index]
 const src=(l,other=contrast)=>picture(reference?(other?l.image2:l.image):source(l).images[l.slice-1])
 const level=()=>state()?.level??.356
 const frameWidth=()=>state()?.width||480
 let selected=null,prior=null,isolated=false,highlight=true,progress=0,flight=0
 const organs=data.organs||[],items=new Map()
 const sourceTitle=reference?'T1 MRI · AI outline':'Reviewed outline'
 const selectedRange=()=>selected?Object.keys(selected.paths).map(Number):null
 const setProgress=()=>{
   cancelAnimationFrame(flight)
   const start=performance.now()
   const frame=now=>{
     const x=reduced?1:clamp((now-start)/540,0,1)
     progress=x*x*(3-2*x);render()
     if(x<1)flight=requestAnimationFrame(frame)
   }
   frame(start)
 }
 function showList(on){
   $('regionList').hidden=on
   $('organList').hidden=!on
   $('organInfo').hidden=!on
   pressed($('showOrgans'),on);pressed($('showRegions'),!on)
   if(!reference)$('chooser').hidden=on
 }
 function focusUI(){
   const active=!!selected
   $('organBar').hidden=$('allBody').hidden=!active
   $('modes').hidden=pins.hidden=$('ticks').hidden=active
   rule.classList.toggle('scoped',active)
   $('portrait').classList.toggle('scoped',active)
   $('workspace').classList.toggle('focused',active)
   text($('pageTitle'),active?selected.name:prior.title)
   text($('pageSubtitle'),active?(contrast?'T1 model · T2 preview':sourceTitle):prior.sub)
   text(document.querySelector('#base small'),active?'Drag to rotate · Slide to explore this organ':prior.hint)
   for(const [item,b] of items)pressed(b,item===selected)
   if(active){
     pressed($('isolate'),isolated);pressed($('highlight'),highlight&&!contrast)
     $('highlight').disabled=!!contrast
     text($('highlight'),contrast?'T1 outline only':'Show outline')
   }
   const range=selectedRange()
   rule.setAttribute('aria-valuemin',range?range[0]+1:1)
   rule.setAttribute('aria-valuemax',range?range.at(-1)+1:levels.length)
 }
 function openOrgan(item){
   if(!selected)prior={index,angle,zoom,spin,title:$('pageTitle').textContent,sub:$('pageSubtitle').textContent,hint:document.querySelector('#base small').textContent}
   stop();turn(false)
   if(contrast)$('chooser').querySelector('.optionRow button').click()
   const switching=!!selected
   selected=item
   const range=selectedRange()
   zoom=1.16;angle=.29;isolated=false;highlight=true
   showList(true)
   focusUI()
   index=range[Math.floor(range.length*.53)]
   if(switching)progress=1
   else setProgress()
   update()
   if(innerWidth<=920)$('workspace').scrollIntoView({block:'center'})
 }
 function leaveOrgan(restore=true){
   if(!selected)return
   cancelAnimationFrame(flight);stop();progress=0;selected=null
   angle=prior.angle;zoom=prior.zoom
   if(restore)index=prior.index
   turn(prior.spin);focusUI();update()
 }
 function setupOrgans(){
   if(!organs.length)return
   $('bodyLists').hidden=false
   text($('showRegions'),reference?'Regions':'Findings')
   text($('showOrgans'),'Organs · '+organs.length)
   $('showRegions').onclick=()=>{leaveOrgan();showList(false)}
   $('showOrgans').onclick=()=>showList(true)
   $('allBody').onclick=()=>leaveOrgan()
   $('isolate').onclick=()=>{isolated=!isolated;pressed($('isolate'),isolated);render()}
   $('highlight').onclick=()=>{highlight=!highlight;pressed($('highlight'),highlight&&!contrast);update()}
   $('organScan').onclick=()=>visit()
   for(const organ of organs){
     const n=Object.keys(organ.paths).length
     const b=option($('organList'),organ.name,(reference?'':organ.series+' · ')+n+' levels',null,()=>openOrgan(organ))
     const img=document.createElement('img');img.className='organIcon';img.alt=''
     b.prepend(img);items.set(organ,b)
   }
   text($('organInfo'),reference?'3D shapes estimated from this T1 scan. Select an organ to check its outline on the MRI.':'These shapes use the outlines you supplied. The body map shows approximate positions.')
   showList(reference)
   document.addEventListener('keydown',e=>{
     if(e.key==='Escape'&&selected&&page==='body'&&!document.querySelector('dialog').open)leaveOrgan()
   })
 }
 function trace(paths,w,h){
   if(!paths)return
   miniCtx.save()
   miniCtx.translate((360-w)/2,(360-h)/2)
   miniCtx.scale(w/256,h/256);miniCtx.lineJoin='round'
   miniCtx.beginPath()
   for(const pp of paths){
     if(pp.length<8)continue
     miniCtx.moveTo(pp[0],pp[1])
     for(let i=2;i<pp.length;i+=2)miniCtx.lineTo(pp[i],pp[i+1])
     miniCtx.closePath()
   }
   miniCtx.fillStyle='rgba(255,185,35,.12)';miniCtx.fill('evenodd')
   miniCtx.lineWidth=2.3;miniCtx.strokeStyle='#1917079e';miniCtx.stroke()
   miniCtx.lineWidth=1.36;miniCtx.strokeStyle='#ffcb53';miniCtx.stroke()
   miniCtx.restore()
 }
 function render(){
   if(!body||page!=='body')return
   const height=ready&&!selected?plane.level:level()
   const middle=900+(900-height*1800)*(1-1/zoom)
   const {project,handle}=body.draw({angle,level:height,scan:ready&&!selected?plane:null,width:frameWidth(),layer:mode,zoom,center:middle,
     organ:selected,reference,sourceSeries:state()?.series,isolated,progress,highlight:highlight&&!contrast&&!!selected?.paths[index]})
   if(!project)return
   const w=canvas.clientWidth,h=canvas.clientHeight
   const span=selected?.78:(project(0,0,0)[1]-project(0,1800,0)[1])/zoom
   const start=(1-span)/2,end=1-start
   const x=Math.min(w-25,w/2+Math.min(w*.41,Math.max(123,h*(selected?.362:.235*zoom))))
   rule.style.top=start*h+'px';rule.style.height=(end-start)*h+'px';rule.style.left=x+'px'
   rule.style.bottom='auto'
   const from=w*.5+h*.067*zoom
   Object.assign(leader.style,{top:handle[1]*h+'px',left:from+'px',width:Math.max(0,x-from)+'px'})
   leader.hidden=!available||!!selected
   if(selected)return
   const placed=[]
   for(const {pin,pt} of marks){
     const [a,b]=project(pt[0],1800*(1-pt[1]),pt[2])
     pin.style.left=a*100+'%';pin.style.top=b*100+'%'
     const profile=Math.abs(Math.sin(angle))
     const behindArm=reference&&pt[1]>.32&&pt[1]<.69&&profile>.9
     const overlap=placed.some(([x,y])=>Math.hypot((a-x)*w,(b-y)*h)<21)
     pin.hidden=a<.025||a>.975||b<0||b>1||overlap||behindArm||available&&Math.abs(b-handle[1])*h<Math.max(20,h*.033)
     if(!pin.hidden)placed.push([a,b])
   }
 }
 function animate(now){
   if(page!=='body'||!spin)return
   if(now-last>30){angle+=Math.min(60,now-last)*.00019;last=now;render()}
   tick=requestAnimationFrame(animate)
 }
 function turn(on){
   cancelAnimationFrame(tick);spin=on;pressed($('auto'),spin)
   if(spin&&page==='body')tick=requestAnimationFrame(animate)
 }
 function magnify(x){zoom=clamp(x,selected?.65:1,selected?2.45:3.8);render()}
 function setMode(i){
   mode=i
   if(i===2&&organs.length)showList(true)
   Array.from($('modes').children).forEach((b,j)=>pressed(b,i===j+1))
   render()
 }
 function marker(title,pt,fn,key){
   if(!pt)return
   const b=button(pins,'',fn)
   b.setAttribute('aria-label',title)
   const mark=add($('ticks'),'i');mark.style.top=100*pt[1]+'%'
   marks.push({pin:b,pt,key})
 }
 function stop(){
   clearInterval(playId);playId=0
   icon($('play'),'play');$('play').setAttribute('aria-label','Play slice sweep')
 }
 function update(){
   if(!available)return
   const l=state(),id=++revision
   const hit=reference?(l.region==='Ankles'?'Lower legs':l.region):focus
   for(const {pin,key} of marks)pressed(pin,key===hit)
   for(const [key,b] of buttons)pressed(b,key===hit)
   $('scrub').value=index
   text($('region'),selected?selected.name:l.region)
   text($('level'),reference?(index+1)+' / '+levels.length:l.series+' · Slice '+l.slice)
   const range=selectedRange()
   const q=range?range.indexOf(index)/Math.max(1,range.length-1):l.level
   grip.style.top=q*100+'%'
   if(selected)focusUI()
   rule.setAttribute('aria-valuenow',index+1)
   rule.setAttribute('aria-valuetext',l.region+', '+(index+1)+' of '+levels.length)
   const img=new Image()
   img.onload=()=>{
     if(id!==revision)return
     const s=source(l)
     const ratio=reference?img.width/img.height:(s.shape[2]*Math.hypot(...s.affine.slice(0,3).map(row=>row[2])))/(s.shape[1]*Math.hypot(...s.affine.slice(0,3).map(row=>row[1])))
     plane.width=img.width;plane.height=Math.max(1,Math.round(img.width/ratio))
     ctx.drawImage(img,0,0,plane.width,plane.height)
     plane.revision=id
     plane.level=l.level
     if(reference){
       plane.station=+l.source.match(/station (\d+)/)?.[1]||1
       plane.masked=l.source.includes('privacy mask')
       $('partial').hidden=!plane.masked
     }
     miniCtx.fillStyle='#000';miniCtx.fillRect(0,0,360,360)
     const w=360*Math.min(1,ratio),h=360*Math.min(1,1/ratio)
     miniCtx.drawImage(plane,(360-w)/2,(360-h)/2,w,h)
     const label=reference&&landmarks[l.region]
     const outline=selected&&!contrast&&highlight&&selected.paths[index]
     const show=!selected&&!!label&&index===label[0]
     $('landmark').hidden=!show
     if(show){
       text($('landmark'),label[1])
       for(const [x,y] of label[2]){
         miniCtx.beginPath();miniCtx.arc(x*360/256,y*360/256,11,0,Math.PI*2)
         miniCtx.lineWidth=7;miniCtx.strokeStyle='#182a32a0';miniCtx.stroke()
         miniCtx.lineWidth=4;miniCtx.strokeStyle='#ffbf39';miniCtx.stroke()
       }
     }
     if(outline){
       trace(outline,w,h);text($('landmark'),'Outline');$('landmark').hidden=false
     }
     ready=true;render()
   }
   img.src=src(l)
   if(page==='scan'||page==='compare')showImages()
 }
 function move(i){
   const range=selectedRange()
   if(range&&(!selected.paths[i])){
     if(page!=='body')leaveOrgan(false)
     else i=range.reduce((a,b)=>Math.abs(b-i)<Math.abs(a-i)?b:a)
   }
   index=clamp(i,0,levels.length-1);update()
 }
 function markTopic(f){
   focus=f
   for(const {pin,key} of marks)pressed(pin,key===focus)
   for(const [key,b] of buttons)pressed(b,key===focus)
 }
 function jump(next){
   stop();turn(false);move(next)
   if(innerWidth<=920)$('workspace').scrollIntoView({block:'center'})
 }
 function showImages(){
   const l=state()
   const boxes=$('scanPanes'),contrasts=page==='compare'?[0,1]:[contrast]
   if(boxes.children.length!==contrasts.length)boxes.replaceChildren()
   for(const [i,c] of contrasts.entries()){
     const box=boxes.children[i]||add(boxes,'div');box.className='radiogram'
     const img=box.querySelector('img')||add(box,'img')
     img.alt=l.region+' · '+(c?'T2':'T1');img.src=src(l,c)
     text(box.querySelector('span')||add(box,'span'),(c?'T2':'T1')+'  ·  '+l.region)
   }
   const paths=selected?.paths[index]
   $('toggleTrace').hidden=!paths||page==='scan'&&!!contrast
   if(paths){
     text($('toggleTrace'),(highlight?'Hide':'Show')+' T1 outline · '+selected.name)
     pressed($('toggleTrace'),highlight)
   }
   for(const node of boxes.querySelectorAll('svg'))node.remove()
   if(paths&&highlight&&!$('toggleTrace').hidden){
     const ns='http://www.w3.org/2000/svg'
     const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
     svg.setAttribute('viewBox','0 0 256 256')
     path.setAttribute('d',paths.filter(pts=>pts.length>=8).map(pts=>'M'+pts.join(' ')+'Z').join(' '))
     path.setAttribute('stroke','#ffca50');path.setAttribute('stroke-width','.8')
     path.setAttribute('fill','#ffc45419');path.setAttribute('fill-rule','evenodd')
     svg.append(path);boxes.firstChild.append(svg)
   }
   text($('back').lastChild,selected?'Organ view':'Full body')
   text($('which'),l.region+'  ·  '+(index+1)+' / '+levels.length)
   text($('origin'),l.source+(page==='compare'?' · Same donor and level, two contrasts. No time interval.':''))
 }
 function enter(next){
   stop();page=next
   const main=page==='body'
   $('bodyPage').hidden=!main
   $('reader').hidden=main||!reference
   document.querySelector('main').hidden=main||reference
   pressed($('bodyTab'),main);pressed($('anatomy'),page==='scan');pressed($('compare'),page==='compare')
   turn(spin)
   if(main){callbacks.leave?.();render()}
   else if(reference)showImages()
   window.scrollTo(0,0)
 }
 function visit(compare=false){
   if(reference)enter(compare?'compare':'scan')
   else{enter('detail');callbacks.open(compare,selected?null:focus,state())}
 }
 function chooseReference(){
   text($('pageTitle'),'Whole-body MRI')
   text($('pageSubtitle'),'Visible Human Project')
   text($('sideTitle'),'Explore anatomy');text($('count'),levels.length+' levels')
   const target=name=>landmarks[name]?.[0]??nearest(levels,regions[name][1])
   const chooser=$('chooser'),row=add(chooser,'div');row.className='row'
   add(row,'span','MRI contrast');add(row,'small','One study')
   const opts=add(chooser,'div');opts.className='optionRow'
   for(const [i,t] of ['T1-weighted','T2-weighted'].entries()){
     const btn=button(opts,t,()=>{
       contrast=i;[...opts.children].forEach((b,j)=>pressed(b,i===j));update()
       for(const [name,node] of buttons)node.querySelector('img').src=src(levels[target(name)])
     })
     pressed(btn,i===0)
   }
   const list=$('regionList')
   for(const [group,keys] of [['Upper body',['Head','Neck','Shoulders','Chest','Abdomen']],['Lower body',['Pelvis','Thighs','Knees','Lower legs','Feet']]]){
     add(list,'div',group).className='group'
     for(const name of keys){
       const pt=regions[name],i=target(name)
       const fn=()=>{leaveOrgan();jump(i)}
       marker(name,pt,fn,name)
       const amount=levels.filter(l=>l.region===name||name==='Lower legs'&&l.region==='Ankles').length
       const label=landmarks[name]?.[1]
       const b=option(list,name,(label&&label!==name?label+' · ':'')+amount+' levels',src(levels[i]),fn)
       buttons.set(name,b)
     }
   }
   const about=$('aboutBody')
   add(about,'b','Build your own atlas')
   add(about,'p','Connect your AI to compare dated reports and link your scans.')
   button(about,'How to get started  →',()=>info(true))
   text($('review'),'Study notes')
   text($('disclosure'),'T1 organ estimates · Illustrated body & bones · Cropped MRI on model')
   text($('credit'),'Courtesy of the U.S. National Library of Medicine')
   $('review').onclick=()=>info(false)
 }
 function info(how){
   text(document.querySelector('dialog h2'),how?'Build your own atlas':'Study notes')
   const el=$('details');el.replaceChildren()
   for(const t of how?[
     'Unzip the project. Double-click Open Soma.html and choose Build my atlas with AI. Pick local AI, Claude Code or Codex.',
     'With cloud AI, prompts leave your computer. Medical details can reach Anthropic through Claude Code or OpenAI through Codex. Check the provider before allowing access.',
     'Keep records outside the project. Open only the clean Soma folder in your assistant and paste the message. Start with the example. For offline use, verify that the model and all tools work without internet.',
     'Your assistant compares written reports. Check every quotation and linked image. A whole-body sweep needs verified images from each region.']
    :[
     'Courtesy of the U.S. National Library of Medicine. Visible Human Project, male donor. These are historical postmortem MRI images, adapted for education. They may not reflect the latest NLM data. No endorsement is implied.',
     'T1 and T2 are two contrasts from one donor. Compare shows the same level with each contrast. There is no clinical history or diagnosis in this example.',
     'TotalSegmentator estimated the organ boundaries on T1 MRI. The 3D surfaces are smoothed. The gold contours follow the original labels on T1 only. Hide the outline for a clean image. The model can miss tissue or include surrounding structures.',
     'The body, skeleton and blue markers are illustrations for navigation. Gold rings indicate example landmarks. The tour combines original head slices with cross-sections reconstructed from coronal images. The 3D slice is cropped to the illustrated outline. Its position is approximate. Open Scans for the full frame. Hatching on the model marks areas hidden for privacy.',
     'This file is for exploration. Use original scans and medical advice for health decisions.'
    ])add(el,'p',t)
   if(!how){
     const a=add(el,'a','Visible Human Project · NLM')
     a.href='https://www.nlm.nih.gov/research/visible/visible_human.html'
     a.rel='noreferrer noopener';a.target='_blank'
   }
   document.querySelector('dialog').showModal()
 }
 function chooseCase(){
   const day=source(state())?.date
   const dates=[...new Set(Object.values(data.dates))].sort()
   text($('pageTitle'),available&&levels[0].region==='Head'&&levels.at(-1).region==='Feet'&&
     levels.some(l=>l.region==='Chest')&&levels.some(l=>l.region==='Abdomen')&&!levels.some(l=>l.gap)?'Whole-body MRI':'Body map')
   text($('pageSubtitle'),available?ymd(day)+' · '+levels.length+' mapped slices':'Illustrative locations only')
   text($('sideTitle'),'Findings');text($('count'),dates.length+' report date'+(dates.length>1?'s':''))
   const chooser=$('chooser'),row=add(chooser,'div');row.className='row'
   add(row,'span','Report timeline');const memo=add(row,'small')
   const range=add(chooser,'input');range.type='range';range.min=0;range.max=dates.length-1;range.value=dates.length-1
   range.setAttribute('aria-label','Reports through date')
   range.hidden=dates.length===1
   const stamps=add(chooser,'div');stamps.className='dates'
   if(dates.length<=4)dates.forEach((d,i)=>button(stamps,ymd(d),()=>{range.value=i;list()}))
   const about=$('aboutBody')
   add(about,'b',available?'Illustrated body · Mapped slices':'Illustrated body · Report regions')
   add(about,'p',available?'The scan date stays fixed as you explore report history.'+(levels.some(l=>l.gap)?' Gaps or changes of scanner position are marked on the slider.':''):'No reviewed level map. Open Scans for the actual images.')
   for(const l of levels)if(l.gap){
     const line=add(rule,'i');line.className='break';line.style.top=l.level*100+'%'
   }
   button(about,'Review scans and citations →',()=>visit())
   function list(){
     const last=dates[+range.value],host=$('regionList')
     text(memo,'Through '+ymd(last));[...stamps.children].forEach((b,i)=>pressed(b,i===+range.value))
     host.replaceChildren();pins.replaceChildren();$('ticks').replaceChildren();marks.length=0;buttons.clear()
     focus=null
     const counts={}
     const groups=new Map()
     for(const f of data.findings){
       const refs=f.history.filter(h=>data.dates[h.report]<=last)
       if(!refs.length)continue
       const latest=refs.at(-1)
       const name=refs.length===1?'One report':f.change==='reported_change'&&latest===f.history.at(-1)?'Reported changes':'Previously described'
       if(!groups.has(name))groups.set(name,[])
       groups.get(name).push({f,latest})
     }
     for(const name of ['Reported changes','One report','Previously described']){
       if(!groups.has(name))continue
       add(host,'div',name).className='group'
       for(const {f,latest} of groups.get(name)){
         const s=series.get(latest.series)
         const fn=()=>{
           const n=levels.findIndex(l=>l.series===latest.series&&l.slice===latest.slice)
           if(n>=0)jump(n)
           markTopic(f);enter('detail');callbacks.topic(f,latest)
         }
         const b=option(host,f.title,ymd(data.dates[latest.report])+(s?' · Slice '+latest.slice:' · Report only'),s?picture(s.images[latest.slice-1]):null,fn)
         buttons.set(f,b)
         const pt=regions[f.region]
         if(pt&&!counts[f.region]){
           const same=data.findings.filter(q=>q.region===f.region&&q.history.some(h=>data.dates[h.report]<=last))
           marker(f.region,pt,()=>{if(same.length===1)fn();else{b.scrollIntoView({block:'nearest'});b.focus()}},f)
           counts[f.region]=true
         }
       }
     }
     render()
   }
   range.oninput=list;list()
 }
 $('bodyTab').onclick=$('back').onclick=()=>enter('body')
 $('anatomy').onclick=()=>visit()
 $('compare').onclick=()=>visit(true)
 $('enlarge').onclick=()=>visit()
 $('toggleTrace').onclick=()=>{highlight=!highlight;update()}
 $('auto').onclick=()=>turn(!spin)
 $('reset').onclick=()=>{angle=.1;turn(false);magnify(1)}
 $('closer').onclick=()=>magnify(zoom*1.25)
 $('further').onclick=()=>magnify(zoom/1.25)
 $('play').onclick=()=>{
   if(playId)return stop()
   const range=selectedRange()
   if(index===(range?.at(-1)??levels.length-1))move(range?.[0]??0)
   icon($('play'),'pause');$('play').setAttribute('aria-label','Pause slice sweep')
   playId=setInterval(()=>index===(range?.at(-1)??levels.length-1)?stop():move(range?range[range.indexOf(index)+1]:index+1),range?270:95)
 }
 ;[...$('modes').children].forEach((b,j)=>b.onclick=()=>setMode(j+1))
 $('scrub').max=levels.length-1
 $('scrub').oninput=e=>move(+e.target.value)
 $('next').onclick=()=>move(index+1);$('prev').onclick=()=>move(index-1)
 rule.setAttribute('aria-valuemin',1);rule.setAttribute('aria-valuemax',levels.length)
 const slide=e=>{
   const box=rule.getBoundingClientRect()
   const fraction=clamp((e.clientY-box.top)/box.height,0,1)
   const items=selectedRange()
   move(items?items[Math.round(fraction*(items.length-1))]:nearest(levels,fraction))
 }
 rule.onpointerdown=e=>{stop();rule.setPointerCapture(e.pointerId);slide(e)}
 rule.onpointermove=e=>{if(rule.hasPointerCapture(e.pointerId))slide(e)}
 rule.onkeydown=e=>{
   const range=selectedRange(),pos=range?range.indexOf(index):index,max=(range||levels).length-1
   const key={Home:0,End:max,ArrowUp:pos-1,ArrowDown:pos+1,PageUp:pos-10,PageDown:pos+10}[e.key]
   if(key!==undefined){e.preventDefault();stop();move(range?range[clamp(key,0,max)]:key)}
 }
 let first=0
 canvas.onpointerdown=e=>{turn(false);first=drag=e.clientX;canvas.setPointerCapture(e.pointerId)}
 canvas.onpointerup=e=>{
   if(!body||selected||Math.abs(e.clientX-first)>4)return
   const b=canvas.getBoundingClientRect()
   const item=body.hit((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)
   if(item)openOrgan(item)
 }
 canvas.onpointermove=e=>{if(drag!==null){angle+=(e.clientX-drag)*.009;drag=e.clientX;render()}}
 canvas.onlostpointercapture=()=>drag=null
 canvas.onkeydown=e=>{
   if(['ArrowRight','ArrowLeft'].includes(e.key)){turn(false);angle+=e.key==='ArrowRight'?.2:-.2;render()}
 }
 canvas.onwheel=e=>{e.preventDefault();magnify(zoom*Math.exp(-e.deltaY*.002))}
 $('close').onclick=()=>document.querySelector('dialog').close()
 rule.hidden=leader.hidden=document.querySelector('.mini').hidden=!available
 if(reference)chooseReference()
 else chooseCase()
 if(!available){
   text(document.querySelector('#base small'),'Drag to rotate · Open Scans to view images')
   $('modes').lastElementChild.hidden=true
 }
 setupOrgans()
 setMode(1);stop();enter('body');update()
 new ResizeObserver(render).observe(canvas)
 createBody(canvas,organs).then(b=>{
   body=b;render();document.body.dataset.ready='yes'
   for(const [item,node] of items)node.querySelector('.organIcon').src=b.thumbnail(item)
 }).catch(error=>{
   console.error(error)
   if(organs.length)showList(false);$('bodyLists').hidden=true
   turn(false);$('unsupported').hidden=false
   rule.hidden=leader.hidden=$('tools').hidden=$('base').hidden=pins.hidden=true
 })
 return {enter}
}
