/* Original stylized synthetic human, sculpted in tools/sculpt.py. No medical image inputs. */
import * as T from './vendor/three.module.min.js';
import {asset} from './lib/asset.js'
const V=(x,y,z)=>new T.Vector3(x,y,z), tau=Math.PI*2;
const vertex=`
 varying vec3 n;
 varying vec3 pt;
 void main(){
   n=normalMatrix*normal;
   pt=position;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
const fragment=`
 varying vec3 n;
 varying vec3 pt;
 uniform vec3 tint;
 uniform float alpha;
 uniform float skin;
 uniform float cut;
 uniform float rib;
 uniform float layer;
 void main(){
   vec3 N=normalize(n);
   float rim=1.-abs(N.z);
   vec3 L=normalize(vec3(-.72,.86,.54));
   float l=clamp(dot(N,L)*.61+.56,0.,1.);
   float glint=pow(max(0.,dot(N,normalize(vec3(-.5,.62,.91)))),26.);
   float reflection=pow(max(0.,dot(N,normalize(vec3(.92,.24,.1)))),4.);
   float a=alpha;
   vec3 rgb=tint*(.61+.36*l)+vec3(.11,.085,.065)*l+vec3(.12,.093,.069)*pow(rim,2.)+vec3(.215)*glint+.22*reflection;
   if(skin>.5){
     float shaft=1.-smoothstep(80.,160.,abs(pt.x));
     float head=smoothstep(1532.,1599.,pt.y);
     float abdomen=smoothstep(729.,947.,pt.y)*(1.-smoothstep(1415.,1560.,pt.y));
     float clear=abdomen*max(shaft,1.-smoothstep(133.,192.,abs(pt.x)))+.46*head;
     float depths=smoothstep(.25,.95,rim);
     float edge=smoothstep(.68,.985,rim);
     vec3 shadow=vec3(.385,.513,.59);
     vec3 light=vec3(.91,.954,.98);
     rgb=mix(shadow,light,.12+.88*l);
     rgb+=reflection*.26+glint*.11;
     rgb=mix(rgb,vec3(.67,.821,.885),depths*.35);
     rgb=mix(rgb,vec3(.21,.41,.5),edge*.81);
     a=mix(.74,.085,clear)+.13*glint+depths*.39+edge*.2;
     if(pt.y>cut)a*=.58;
     if(layer>.5){
       float above=smoothstep(cut-3.,cut+3.,pt.y);
       float faceShade=1.-smoothstep(1650.,1700.,pt.y);
       float faceAlpha=smoothstep(1525.,1600.,pt.y)*faceShade*.68;
       float bodyAlpha=mix(1.,.165+.48*depths+.18*edge+faceAlpha,above);
       rgb=mix(rgb,vec3(.48,.62,.68),.11+.18*depths);
       a=layer<1.5?bodyAlpha:(layer>3.5?.71+.17*depths:.06+.21*depths);
       float hem=723.+.0019*pt.x*pt.x;
       if(pt.y<983.+.00034*pt.x*pt.x && pt.y>hem && abs(pt.x)<214.){
         rgb=mix(vec3(.067,.115,.15),vec3(.205,.31,.36),l)+.025*glint;
         if(pt.y>965.+.00034*pt.x*pt.x)rgb*=.82;
         a=layer<1.5||layer>3.5?max(.59,1.-above*.44):.17;
       }
       if(layer>4.5)a=.035+.11*depths;
     }
   }else if(layer<.5&&pt.y>cut)a*=rib>.5?.48:.73;
   else if(layer>0.5){
     rgb=rgb*.89+vec3(.025,.013,.008);
     if(layer<1.5&&rib>.5)a*=.53;
   }
   gl_FragColor=vec4(rgb,clamp(a,0.,1.));
 }`;
function appearance(hex,opacity=1,skin=false,rib=false){
 const tint=new T.Color(hex).convertLinearToSRGB()
 return new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
  transparent:true,depthWrite:!skin&&!rib,uniforms:{tint:{value:tint},alpha:{value:opacity},skin:{value:+skin},rib:{value:+rib},cut:{value:2000},layer:{value:0}}})
}
function sculpt(buffer,scene){
 let ptr=0
 const palette=[
  [0xcfe8ef,1,90,true],[0xe08d70,1.,9],[0xd9897c,.89,7],[0xb63325,1,10],
  [0x9b3e31,1,11],[0x128665,1,13],[0xb64c35,1,5],[0xd18567,.85,4],[0xbd6756,.86,6],
  [0x168091,.84,14],[0xebdfc8,.93,2]
 ]
 while(ptr<buffer.byteLength){
  const header=new DataView(buffer,ptr,12),id=header.getUint32(0,true),n=header.getUint32(4,true),m=header.getUint32(8,true);ptr+=12
  const p=Float32Array.from(new Int16Array(buffer,ptr,n*3),x=>x/16);ptr+=n*6
  const faces=new Uint16Array(buffer,ptr,m*3);ptr+=m*6
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(p,3))
  geo.setIndex(new T.BufferAttribute(faces,1));geo.computeVertexNormals()
  const [color,alpha,order,skin]=palette[id]
  const obj=new T.Mesh(geo,appearance(color,alpha,skin))
  obj.name=skin?'skin':id===10?'bone':'organ'
  obj.renderOrder=order;scene.add(obj)
 }
}
function skeleton(scene){
 // Coordinate system matches the sculpture. The long bones, ribs, vertebrae
 // and vessels are joined into small batches for steady interactive scrubbing.
 const parts=new Map()
 const add=(id,geo)=>{
  if(!parts.has(id))parts.set(id,{p:[],faces:[]})
  const {p,faces}=parts.get(id),start=p.length/3,ix=geo.index.array
  p.push(...geo.attributes.position.array)
  for(const i of ix)faces.push(i+start)
  geo.dispose()
 }
 const tube=(id,r,points,steps=24)=>{
  let curve=new T.CatmullRomCurve3(points.map(q=>V(...q)))
  add(id,new T.TubeGeometry(curve,steps,r,9,false))
 }
 const oval=(id,x,y,z,w,h,d)=>add(id,new T.SphereGeometry(1,14,9).scale(w,h,d).translate(x,y,z))
 for(let i=0;i<24;i++){
  const y=971+30*i-.2*i*i,z=-50+17*Math.sin((y-957)/93)+40*Math.min(1,Math.max(0,(y-1430)/102)),w=24-i*.39
  oval(0,0,y,z,w,15-i*.165,w*.8)
  for(const k of [-1,1])oval(0,k*w*.9,y,z-15,w*.55,7,9)
 }
 for(const s of [-1,1]){
  const t=(id,r,pts)=>tube(id,r,pts.map(([x,y,z])=>[x*s,y,z]))
  const joint=(x,y,z,w,h,d)=>oval(0,x*s,y,z,w,h,d)
  t(0,15,[[90,855,3],[112,813,1],[107,732,5],[100,602,12],[103,504,4]])
  joint(90,855,3,23,23,23);joint(111,819,0,20,30,22)
  for(let f of [-1,1])joint(102+f*15,506,9,16,24,24)
  joint(101,475,29,25,24,16)
  t(0,11,[[97,459,5],[100,350,2],[104,254,1],[102,103,1]])
  t(0,6,[[133,446,-8],[131,340,-10],[127,217,-11],[130,92,-14]])
  joint(99,452,6,29,21,24);joint(110,91,-8,25,20,24)
  joint(210,1404,8,28,30,27)
  t(0,12,[[210,1404,8],[231,1321,1],[246,1222,-16],[256,1154,-27]])
  joint(256,1154,-27,22,22,24)
  t(0,7,[[246,1137,-30],[269,1048,-17],[291,940,18],[299,881,43]])
  t(0,7,[[267,1134,-24],[291,1039,4],[306,943,20],[315,880,28]])
  joint(307,862,41,20,18,19)
  t(0,8,[[4,1441,74],[64,1455,71],[120,1461,46],[174,1450,25],[197,1440,9]])
  t(1,4,[[2,1437,-56],[45,1466,-53],[88,1456,-20],[91,1424,34],[26,1402,67],[4,1400,77]])
  for(let i=0;i<10;i++){
   const h=1421-22*i,r=99+53*Math.sin(.33*i+.1),d=81+22*Math.sin(.29*i+.3)
   const end=i<7?9:(i-6)*25
   t(1,4.8,[[6,h,-62],[r*.53,h+12,-d*.89],[r*.92,h-4,-d*.46],[r,h-24,3],[r*.8,h-43,d*.64],[r*.55,h-57,d*.93],[end,h-62+(i>4?8*(i-4):0),d]])
  }
  t(2,5,[[12,1369,26],[54,1363,24],[85,1347,29],[102,1313,32]])
  t(2,4,[[16,1396,25],[19,1440,27],[21,1470,20],[17,1558,16]])
  t(2,5,[[7,993,-14],[32,957,-8],[73,885,25],[72,811,57]])
  t(3,8,[[0,1393,4],[20,1374,7],[46,1360,14],[72,1321,19]])
 }
 tube(2,10,[[5,1326,56],[8,1371,61],[27,1395,44],[29,1398,2],[20,1373,-22],[14,1295,-31],[11,1158,-22],[10,981,-13]],44)
 tube(3,11,[[0,1588,20],[0,1520,22],[0,1441,17],[0,1392,4]])
 for(let j=0;j<14;j++)oval(3,0,1425+j*10,17+j*.38,12,2.1,13)
 const materials=[[0xf6e6c6,.82,1],[0xffecc9,.37,20],[0xcf4131,.95,12],[0xf0cdac,.9,8]]
 for(const [id,{p,faces}] of parts){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setIndex(faces);geo.computeVertexNormals()
  const [color,a,order]=materials[id],obj=new T.Mesh(geo,appearance(color,a,false,id===1))
  obj.name=id<2?'bone':'organ'
  obj.renderOrder=order;scene.add(obj)
 }
}
function section(){
 const m=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,
  uniforms:{MRI:{value:null}},
  vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
    varying vec2 v;uniform sampler2D MRI;
    void main(){
     vec4 img=texture2D(MRI,v);
     vec2 offset=vec2(.007,.013);
     float a=0.;
     for(int i=0;i<12;i++){
      float t=float(i)*.5236;
      vec4 c=texture2D(MRI,v+vec2(cos(t),sin(t))*offset);
      a=max(a,c.r*c.a);
     }
     if(a<.055&&img.r*img.a<.05)discard;
     vec3 color=mix(vec3(.0,.815,.912),img.rgb*1.14,smoothstep(.035,.075,img.r*img.a));
     gl_FragColor=vec4(color,1.);
    }`})
 const plane=new T.Mesh(new T.PlaneGeometry(820,820),m)
 plane.rotation.x=-Math.PI/2;plane.renderOrder=100
 return plane
}
function reconstruction(item){
 const geo=new T.BufferGeometry()
 const binary=(s,Type)=>new Type(Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer)
 const points=Float32Array.from(binary(item.points,Int16Array),v=>v/16)
 geo.setAttribute('position',new T.BufferAttribute(points,3))
 geo.setIndex(new T.BufferAttribute(binary(item.triangles,Uint16Array),1))
 geo.computeVertexNormals();geo.computeBoundingBox()
 const colors={liver:0x9e372b,spleen:0x823c57,heart:0xbc4341,brain:0xe49976,lung:0xd99186,kidney:0xb34830,stomach:0xda8070,gallbladder:0x478569,aorta:0xe45247,pancreas:0xe4a375}
 const key=Object.keys(colors).find(k=>item.name.toLowerCase().includes(k))
 const color=colors[key]||0xb96749
 const mat=new T.ShaderMaterial({
   transparent:true,side:T.DoubleSide,
   uniforms:{tint:{value:new T.Color(color).convertLinearToSRGB()},strength:{value:1},cutY:{value:3000}},
   vertexShader:vertex,fragmentShader:`
    varying vec3 n;
    varying vec3 pt;
    uniform vec3 tint;
    uniform float strength;
    uniform float cutY;
    void main(){
      vec3 N=normalize(n);
      if(!gl_FrontFacing)N=-N;
      float diffuse=max(0.,dot(N,normalize(vec3(-.6,.8,.67))));
      float edge=pow(1.-abs(N.z),2.2);
      float spec=pow(max(0.,dot(N,normalize(vec3(-.35,.39,.91)))),36.);
      float fill=max(0.,dot(N,normalize(vec3(.82,.43,-.35))));
      vec3 rgb=tint*(.62+.51*diffuse+.25*fill)+vec3(.11,.08,.063)*diffuse;
      rgb+=vec3(.25,.2,.17)*spec+vec3(.15,.16,.17)*edge;
      float section=1.-smoothstep(.2,1.8,abs(pt.y-cutY));
      rgb=mix(rgb,vec3(1.,.72,.23),section*.94);
      gl_FragColor=vec4(rgb,strength);
    }`
 })
 const obj=new T.Mesh(geo,mat)
 obj.userData={item,lung:key==='lung'}
 return obj
}
export async function createBody(canvas,organs=[]){
 const buffer=await asset('mannequin.bin')
 const renderer=new T.WebGLRenderer({canvas,alpha:true,preserveDrawingBuffer:true,antialias:true})
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,6400)
 sculpt(buffer,scene);skeleton(scene)
 const objects=scene.children.slice()
 const models=organs.map(reconstruction)
 for(const obj of models)scene.add(obj)
 const pick=new T.Raycaster()
 function hit(x,y){
  pick.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera)
  return pick.intersectObjects(models.filter(m=>m.visible),false)[0]?.object.userData.item
 }
 const sheet=section();scene.add(sheet)
 let tex=null, prevW=0,prevH=0
 function draw({angle=0,level=0,scan,layer=0,width=820,zoom=1,center=900,organ=null,sourceSeries,progress=0,isolated=false,highlight=false}={}){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return {sinus:[.5,.12],gall:[.44,.35],handle:[.72,.5]}
  if(w!==prevW||h!==prevH){
   prevW=w;prevH=h;renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.setSize(w,h,false)
  }
  const target=models.find(obj=>obj.userData.item===organ)
  const tilt=target?.12:layer?.046:.12
  const side=target?target.geometry.boundingBox.getSize(V()):null
  const full=(layer?Math.max(967,363*h/w):1000)/zoom
  const size=target?Math.max(side.y*.92,Math.hypot(side.x,side.z)*h/w*1.04,65)/zoom:full
  const top=full+(size-full)*progress,half=top*w/h
  const at=V(0,center,0)
  if(target)at.lerp(target.geometry.boundingBox.getCenter(V()),progress)
  Object.assign(camera,{top,bottom:-top,left:-half,right:half});camera.updateProjectionMatrix()
  camera.position.set(-Math.sin(angle)*3000,Math.tan(tilt)*3000,Math.cos(angle)*3000).add(at)
  camera.lookAt(at);camera.updateMatrixWorld()
  const y=1800*(1-level)
  sheet.visible=!!((layer||level>0)&&scan)
  for(const ob of objects){
   ob.material.uniforms.cut.value=sheet.visible?y:2000
   ob.material.uniforms.layer.value=layer
   const generic=ob.name==='organ'&&models.length
   ob.visible=target?(!isolated&&ob.name==='skin'):!generic&&(!layer||layer===1||ob.name==='skin'||layer===2&&ob.name==='organ'||layer===3&&ob.name==='bone')
   if(target)ob.material.uniforms.layer.value=5
  }
  for(const ob of models){
   const selected=ob===target
   const series=ob.userData.item.series
   ob.visible=(!series||series===sourceSeries)&&(target?(selected||!isolated):layer===1||layer===2)
   const alpha=target?(selected?1:.048):ob.userData.lung?.42:1
   ob.material.depthWrite=alpha===1
   ob.material.uniforms.strength.value=alpha
   ob.material.uniforms.cutY.value=highlight&&selected?y:3000
   ob.renderOrder=alpha===1?10:17
  }
  if(sheet.visible){
   if(tex?.image!==scan){
    tex?.dispose(); tex=new T.CanvasTexture(scan);tex.flipY=false;tex.generateMipmaps=false
    tex.minFilter=T.LinearFilter;sheet.material.uniforms.MRI.value=tex
   }
   if(tex.userData.revision!==scan.revision){tex.needsUpdate=true;tex.userData.revision=scan.revision}
   if(!layer)tex.needsUpdate=true
   sheet.scale.set(width/820,width/820*scan.height/scan.width,1)
   sheet.position.y=y
   const dir=V(-Math.sin(angle),0,Math.cos(angle))
   sheet.quaternion.setFromAxisAngle(V(dir.z,0,-dir.x),layer?.38:.4).multiply(new T.Quaternion().setFromAxisAngle(V(1,0,0),-Math.PI/2))
  }
  renderer.render(scene,camera)
  const project=(x,y,z)=>{
   const p=V(x,y,z).project(camera)
   return [.5+.5*p.x,.5-.5*p.y]
  }
  const handle=project(0,y,0)
  handle[0]=.5+Math.min(.4,405/(2*half))
  return {sinus:project(-34,1656,78),gall:project(-65,1188,88),handle,project}
 }
 function thumbnail(item){
  // Render the actual estimated surface into a small, isolated view.
  const obj=models.find(m=>m.userData.item===item)
  const scene2=new T.Scene(),copy=obj.clone()
  copy.material=obj.material.clone();copy.material.uniforms.strength.value=1
  copy.material.depthWrite=true
  scene2.add(copy)
  const bounds=obj.geometry.boundingBox,at=bounds.getCenter(V()),size=bounds.getSize(V())
  const r=Math.max(size.y,Math.hypot(size.x,size.z)*.79)*.63
  const side=Math.min(canvas.width,canvas.height)
  if(!side)return ''
  const eye=new T.OrthographicCamera(-r*canvas.width/side,r*canvas.width/side,r*canvas.height/side,-r*canvas.height/side,.1,6400)
  eye.position.copy(at).add(V(-340,230,940));eye.lookAt(at)
  renderer.render(scene2,eye)
  const c=document.createElement('canvas');c.width=c.height=108
  c.getContext('2d').drawImage(canvas,(canvas.width-side)/2,(canvas.height-side)/2,side,side,0,0,108,108)
  copy.material.dispose()
  renderer.render(scene,camera)
  return c.toDataURL()
 }
 return {draw,hit,thumbnail}
}
