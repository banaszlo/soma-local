import * as T from '../vendor/three.module.min.js'

// DICOM coordinates are left, posterior, superior. In this view +Y is up.
const pos=(x,y,z)=>new T.Vector3(x,z,-y)
export function scene(canvas) {
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
 renderer.setPixelRatio(Math.min(2,window.devicePixelRatio || 1))
 const world=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10000)
 const pivot=new T.Group(),group=new T.Group(),sun=new T.DirectionalLight(0xfffaf4,2.1)
 camera.position.set(0,0,5000)
 sun.position.set(1,2,2)
 pivot.add(group)
 world.add(pivot,sun,new T.HemisphereLight(0xf5fbff,0xd1dde4,1.85))
 let span=1,spin=false,down=null,axis,tex,plane,edge,ticket=0,then=0
 const draw=()=>{
   const w=canvas.clientWidth,h=canvas.clientHeight
   if(!w||!h)return
   const x=span*Math.max(1,w/h),y=span*Math.max(1,h/w)
   Object.assign(camera,{left:-x,right:x,top:y,bottom:-y})
   camera.updateProjectionMatrix()
   renderer.render(world,camera)
 }
 new ResizeObserver(()=>{
   if(canvas.clientWidth&&canvas.clientHeight){
     renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
     draw()
   }
 }).observe(canvas)
 function setSpin(on){
   cancelAnimationFrame(ticket)
   spin=on
   document.getElementById('rotate').textContent=spin?'Pause':'Rotate'
   if(spin)ticket=requestAnimationFrame(function tick(t){
     pivot.rotation.y+=Math.min(50,t-then)*.00023
     then=t;draw()
     ticket=requestAnimationFrame(tick)
   })
 }
 document.getElementById('rotate').onclick=()=>setSpin(!spin)
 canvas.onpointerdown=e=>{
   down=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);setSpin(false)
 }
 canvas.onpointermove=e=>{
   if(!down)return
   pivot.rotation.y+=(e.clientX-down[0])*.009
   pivot.rotation.x=Math.max(-1.5,Math.min(1.5,pivot.rotation.x+(e.clientY-down[1])*.009))
   down=[e.clientX,e.clientY];draw()
 }
 canvas.onlostpointercapture=()=>down=null
 canvas.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return
   setSpin(false);pivot.rotation.y+=e.key==='ArrowRight'?.2:-.2;draw()
 }
 canvas.onwheel=e=>{
   e.preventDefault()
   camera.zoom=Math.max(.65,Math.min(4,camera.zoom*Math.exp(-.002*e.deltaY)));draw()
 }
 function clean(){
   setSpin(false)
   for(const c of group.children){c.geometry.dispose();c.material.dispose()}
   group.clear();tex?.dispose();tex=null;plane=null
 }
 function show(s,others){
   clean()
   const bounds=new T.Box3()
   const layers=[]
   for(const stack of [s,...others])for(const [i,surface] of stack.surfaces.entries()){
     const geo=new T.BufferGeometry(),v=Float32Array.from(surface.vertices)
     for(let k=0;k<v.length;k+=3){const y=v[k+1];v[k+1]=v[k+2];v[k+2]=-y}
     geo.setAttribute('position',new T.BufferAttribute(v,3))
     geo.setIndex(surface.faces);geo.computeVertexNormals();geo.computeBoundingBox()
     bounds.union(geo.boundingBox)
     const outer=surface.label==='Signal boundary'
     const obj=new T.Mesh(geo,new T.MeshStandardMaterial({
       color:outer?0x9ac4ce:[0xff9556,0xff8167,0xf4cc71][i%3],
       roughness:.64,side:T.DoubleSide,transparent:outer,opacity:outer?.35:1,depthWrite:!outer
     }))
     if(!outer)obj.renderOrder=1
     group.add(obj);layers.push({obj,label:stack===s?surface.label:stack.id+' · '+surface.label})
   }
   const [nz,nr,nc]=s.shape
   const at=(k,r,c)=>pos(...s.affine.slice(0,3).map(([z,y,x,t])=>k*z+r*y+c*x+t))
   const corners=[at(0,-.5,-.5),at(0,-.5,nc-.5),at(0,nr-.5,nc-.5),at(0,nr-.5,-.5)]
   axis=at(1,0,0).sub(at(0,0,0))
   for(const v of corners){bounds.expandByPoint(v);bounds.expandByPoint(v.clone().addScaledVector(axis,nz-1))}
   group.position.copy(bounds.getCenter(new T.Vector3()).negate())
   span=bounds.getSize(new T.Vector3()).length()*.46
   pivot.rotation.set(.50,-.45,0,'YXZ')
   camera.zoom=1
   const planeGeo=new T.BufferGeometry()
   planeGeo.setFromPoints(corners)
   planeGeo.setAttribute('uv',new T.Float32BufferAttribute([0,1,1,1,1,0,0,0],2))
   planeGeo.setIndex([0,1,2,2,3,0])
   tex=new T.Texture();tex.colorSpace=T.SRGBColorSpace
   tex.minFilter=T.LinearFilter;tex.generateMipmaps=false
   const section=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
   // Remove only near-black background from the 3D illustration. The 2D preview stays intact.
   section.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif(diffuseColor.r<0.003) discard;')
   }
   plane=new T.Mesh(planeGeo,section)
   edge=new T.LineLoop(new T.BufferGeometry().setFromPoints(corners),new T.LineBasicMaterial({color:0x00b2cb,transparent:true,opacity:.35}))
   group.add(plane,edge)
   setSpin(!matchMedia('(prefers-reduced-motion: reduce)').matches)
   return layers
 }
 function move(img,k){
   if(!plane)return
   plane.position.copy(axis).multiplyScalar(k);edge.position.copy(plane.position)
   tex.image=img;tex.needsUpdate=true;draw()
 }
 return {show,move,clean,draw}
}
