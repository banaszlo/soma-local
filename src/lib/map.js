// The location is a user-selected navigation aid, independent of scanner geometry.
import {createBody} from '../body.js'
export const regions={
 'Head':[0,1695,54],'Neck':[0,1530,18],
 'Right shoulder':[-209,1407,8],'Left shoulder':[209,1407,8],
 'Chest':[0,1325,83],'Upper back':[0,1330,-58],
 'Abdomen':[0,1150,93],'Lower back':[0,1060,-47],
 'Pelvis':[0,877,45],'Right arm':[-261,1110,0],'Left arm':[261,1110,0],
 'Right thigh':[-100,687,10],'Left thigh':[100,687,10],
 'Right knee':[-100,476,24],'Left knee':[100,476,24],
 'Right foot':[-110,64,70],'Left foot':[110,64,70]
}
const box=document.querySelector('#atlas').content.firstElementChild.cloneNode(true)
const canvas=box.querySelector('canvas'),turn=box.querySelector('#turn'),host=box.querySelector('.atlasPins')
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
let angle=.18,rotate=!reduced,drag=null,model,job=0,last=0
// Fetch only the fixed, generated mannequin, before any file selection.
createBody(canvas).then(body=>{
 model=body;update()
}).catch(()=>{
 box.querySelector('small').textContent='3D unavailable · Use the saved slices list'
 turn.hidden=true
})
function update(){
 cancelAnimationFrame(job)
 if(!box.isConnected||!model||!canvas.clientWidth)return
 const {project}=model.draw({angle})
 if(!project)return
 for(const b of host.children){
  const [x,y]=project(...regions[b.dataset.region])
  b.style.left=x*100+'%';b.style.top=y*100+'%'
 }
 if(rotate)job=requestAnimationFrame(t=>{
  angle+=Math.min(50,t-last)*.00023;last=t;update()
 })
}
function spin(value){
 rotate=value;turn.textContent=rotate?'Pause rotation':'Rotate';update()
}
turn.onclick=()=>spin(!rotate)
canvas.onpointerdown=e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId);spin(false)}
canvas.onpointermove=e=>{if(drag!==null){angle+=(e.clientX-drag)*.009;drag=e.clientX;update()}}
canvas.onlostpointercapture=()=>drag=null
canvas.onkeydown=e=>{
 if(['ArrowLeft','ArrowRight'].includes(e.key)){angle+=e.key==='ArrowRight'?.2:-.2;spin(false)}
}
new ResizeObserver(update).observe(canvas)
export function attach(container){
 container.append(box);spin(rotate)
}
export function detach(){
 cancelAnimationFrame(job);box.remove();host.replaceChildren()
}
export function locations(notes,current,go){
 host.replaceChildren()
 const used=new Set()
 for(const n of notes){
  if(!n.region||used.has(n.region))continue
  used.add(n.region)
  const group=notes.filter(x=>x.region===n.region)
  const b=document.createElement('button')
  b.dataset.region=n.region
  b.title=n.region+' · '+group.length+' saved'
  b.setAttribute('aria-label',b.title)
  b.setAttribute('aria-pressed',String(group.includes(current)))
  b.textContent=group.length>1?group.length:''
  b.onclick=()=>{spin(false);go(group[(group.indexOf(current)+1)%group.length])}
  host.append(b)
 }
 update()
}
export function controls(el){
 const form=document.querySelector('#pinForm').content.firstElementChild.cloneNode(true)
 el.append(form)
 const region=form.querySelector('select')
 region.add(new Option('Choose region',''))
 for(const name of Object.keys(regions))region.add(new Option(name,name))
 return {region,label:form.querySelector('input'),apply:form.querySelector('button')}
}
