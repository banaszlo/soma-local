// A procedural axial atlas for illustration only. No images or volume input.
// Coordinates use an anterior-up field of view, in local drawing units.
const sheet=n=>{const s=document.createElement('canvas');s.width=s.height=n;return s}
const output=sheet(512),out=output.getContext('2d'),layer=sheet(354),c=layer.getContext('2d')
const {PI,sin,cos,max,min}=Math, tau=2*PI
const grey=v=>'rgb('+max(0,min(255,Math.round(v)))+' '+max(0,min(255,Math.round(v)))+' '+max(0,min(255,Math.round(v)))+')'
function ramp(a,b,t){const u=min(1,max(0,(t-a)/(b-a)));return u*u*(3-2*u)}
const band=(a,b,c,d,z)=>ramp(a,b,z)*ramp(d,c,z)
let seed=72,study=2
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function grain(n){
 const g=sheet(n),ctx=g.getContext('2d'),image=ctx.createImageData(n,n)
 for(let i=0;i<image.data.length;i+=4){
  const v=128+106*(rnd()+rnd()-1)
  image.data[i]=image.data[i+1]=image.data[i+2]=v
  image.data[i+3]=255
 }
 ctx.putImageData(image,0,0)
 return g
}
const textures=[grain(43),grain(191),grain(411)]
function at(x,y,w,h,angle,fn){
 c.save();c.translate(x,y);if(angle)c.rotate(angle);c.scale(w,h);fn();c.restore()
}
const both=fn=>{fn(1);at(0,0,-1,1,0,()=>fn(-1))}
function fade(f,fn){
 if(f<=.001)return
 const start=seed;c.save();c.globalAlpha*=f;fn();c.restore();seed=start
}
function oval(x,y,w,h,value,rot=0,rim=0,scatter=.039){
 if(w<.6||h<.6)return
 at(x,y,w,h,rot,()=>{
  const phase=rnd()*tau
  c.beginPath()
  for(let j=0;j<=32;j++){
   const a=j*tau/32,k=1+scatter*(.72*sin(3*a+phase)+.39*cos(6*a-2*phase)+.44*sin(9*a+phase))
   const u=cos(a)*k,v=sin(a)*k
   if(j===0)c.moveTo(u,v);else c.lineTo(u,v)
  }
  c.closePath()
  const g=c.createRadialGradient(-.1,-.12,.03,0,0,1.05)
  g.addColorStop(0,grey(value+max(5,value*.11)))
  g.addColorStop(.79,grey(value-3))
  g.addColorStop(.93,grey(value*.78));g.addColorStop(1,grey(value*.46))
  c.fillStyle=g;c.fill()
  if(rim){c.lineWidth=2.1/Math.sqrt(w*h);c.strokeStyle=grey(rim);c.stroke()}
 })
}
function path(d,tone,width=0){
 const p=new Path2D(d)
 if(width){c.strokeStyle=grey(tone);c.lineWidth=width;c.stroke(p)}
 else{c.fillStyle=grey(tone);c.fill(p)}
}
function bone(x,y,w,h,a=0){
 oval(x,y,w,h,18,a,157,.06)
 oval(x,y,w*.73,h*.73,115,a,34,.09)
}
function spine(y,k){
 at(0,y,k,k,0,()=>{
  both(()=>{
   oval(39,24,34,36,72,-.3,143,.12)
   oval(53,26,13,26,56,.12,95)
   oval(51,-19,20,30,61,.38,134,.06)
   bone(29,12,17,7,-.12);bone(14,22,10,9)
   oval(13,10,7,9,16)
  })
  bone(0,34,5,21)
  oval(0,16,14,12,190,0,39,.09);oval(-1,15,8,7,68)
  bone(0,-6,25,18)
  oval(-2,-5,18,8,96,.1)
  oval(-16,-32,10,10,16,0,190)
  oval(7,-32,8,12,33,.5,145)
 })
}
function brain(t){
 both(side=>{
  oval(77,0,75,180,112,side*.02,39,.045)
  c.save();c.beginPath();c.ellipse(76,0,73,170,0,0,tau);c.clip()
  for(let j=0;j<20;j++){
   const a=-1.52+j*.17, dx=cos(a),dy=sin(a)
   const x=65+dx*72,y=dy*153,u=.32*sin(4*a+26*t)
   oval(x,y,18+rnd()*14,12+rnd()*16,141,a+u,174,.18)
   oval(x-dx*10,y-dy*12,19,12,100,a+u,0,.2)
  }
  for(let j=0;j<12;j++){
   const x=17+rnd()*15,y=25*j-146
   oval(x,y,19,17,129,.2,165,.13);oval(x+11,y,16,13,104,.14)
  }
  path('M17 -51 Q50 -73 40 -48 Q13 -20 36 37 Q43 54 62 70 Q26 57 20 33 Q0 -11 17 -51',190)
  oval(30,11,10,20,83,-.44,115,.12)
  c.restore()
 })
 path('M0 -172 Q-6 -109 3 -77 T1 31 Q5 99 0 170',190,3)
 oval(0,22,9,23,91,0,139)
}
function head(t){
 const descent=ramp(.049,.112,t),back=ramp(.087,.132,t)
 at(0,0,.89-.025*descent,1,0,()=>{
  oval(0,0,209,221,157,0,50,.028)
  oval(0,2,200,215,36,0,91,.023)
  oval(0,0,185,201,125,0,47,.032)
  oval(0,2,173,194,16,0,50,.021)
  both(()=>oval(174,-8,19,68,72,.25,114,.12))
  fade(1-back,()=>at(0,59*descent,1,.99-.32*descent,0,()=>brain(t)))
  fade(descent,()=>{
   both(()=>{
    oval(181,19,31,37,85,-.37,119,.18)
    oval(186,19,18,23,12,.3,153,.22)
    oval(116,-58,51,61,83,.36,179,.11)
    bone(134,-40,15,22,.55)
    oval(70,-114,42,51,183,.13,22,.07)
    oval(68,-119,36,37,136,-.06,72,.08)
    oval(68,-114,33,33,199,0,80,.035)
    oval(68,-141,14,6,94,.05)
    oval(63,-41,42,40,9,.7,154,.16)
    oval(36,-14,22,20,35,.6,109,.18)
    oval(21,-102,15,62,20,-.11,150,.16)
    oval(26,-118,5,23,101,.27)
   })
   const radius=8+4*study
   fade(band(.071,.077,.083,.09,t),()=>oval(-67,-10-radius,radius,radius,220))
   oval(0,-177,32,55,100,0,117,.12)
   oval(0,-176,19,36,9,.03,157,.11)
   oval(0,-132,4,75,117,.01)
   oval(1,-8,17,24,24,0,130)
  })
  fade(ramp(.079,.107,t),()=>{
   oval(0,-93,145,116,91,0,112,.09)
   both(()=>{
    oval(113,-63,38,72,76,.32,155)
    bone(82,-90,26,68,.49)
    oval(40,-149,35,26,17,.34,168,.19)
    oval(58,-151,15,24,68,.8,129)
    oval(56,-29,24,47,63,.31,139)
    oval(72,3,14,23,25,.15,144)
   })
   oval(0,-93,53,60,78,0,131,.14)
   oval(0,-21,31,25,7,0,120,.16)
  })
  fade(back,()=>{oval(0,91,154,112,92,0,143,.11);spine(72,1.65)})
 })
}
function neck(t){
 const p=ramp(.14,.193,t), f=1-.5*p
 at(0,0,1,f,0,()=>{
  oval(0,0,220,192,163,0,91,.032)
  oval(0,0,201,177,106,0,47,.05)
  both(()=>{
   oval(134,-32,36,101,63,.45,192,.09)
   oval(145,66,33,61,74,.68,130,.13)
   oval(87,-25,17,29,25,.27,174)
   oval(66,-36,14,21,16,0,147)
   oval(63,-88,40,20,100,.87,181,.1)
   oval(27,-120,17,28,69,.23,145)
  })
  oval(0,-71,47,55,112,0,57,.16);oval(0,-60,32,38,7,-.04,134,.11)
  spine(45,1.72)
 })
}
function air(side,z){
 const k=ramp(.165,.23,z),v=ramp(.252,.341,z)
 at(99+9*sin(25*z),8+43*v, .53+.47*k-.28*v, .47+.53*k-.54*v,side*.08,()=>{
  const outline=new Path2D('M-54 -92 Q-18 -137 51 -97 Q99 -68 97 24 Q91 113 27 119 Q-60 133 -78 68 Q-86 44 -58 27 Q-13 9 -34 -19 Q-77 -62 -54 -92')
  c.fillStyle=grey(17);c.fill(outline);c.lineWidth=2;c.strokeStyle=grey(106);c.stroke(outline)
  c.save();c.clip(outline)
  for(let j=0;j<95;j++){
   const x=rnd()*180-90,y=rnd()*230-115,r=rnd()*2.2+1
   c.fillStyle=grey(30+78*rnd());c.beginPath();c.arc(x,y,r,0,tau);c.fill()
  }
  for(let j=0;j<11;j++){
   const x=22+rnd()*61,y=rnd()*201-100
   path('M-38 0 Q0 '+y*.52+' '+x+' '+y,45+rnd()*35,1+rnd()*2.2)
  }
  c.restore()
  oval(-24,0,16,22,70,.5,105,.17);oval(-20,1,9,11,8)
 })
}
function liver(z){
 const p=ramp(.326,.404,z)
 at(-98,-15+33*p,1-.48*p,1-.41*p,0,()=>{
  const d='M-81 85 Q-137 55 -109 -28 Q-92 -100 -27 -102 Q61 -116 141 -65 Q166 -49 131 -41 Q109 -26 64 -19 Q31 -8 19 22 Q-12 72 -46 85 Q-67 91 -81 85'
  path(d,99);path(d,151,1.6)
  path('M-84 -62 Q-27 -30 -5 -33 L36 -53 M-43 -15 L-70 52 M27 -42 L81 -68',64,3)
  path('M-74 5 Q-11 -27 -2 -32 L23 -25',48,6)
  for(let j=0;j<19;j++)oval(rnd()*109-91,rnd()*54-68,rnd()*5+2,rnd()*4+1,36,.5,112)
 })
 oval(98,-32,80,54,132,.36,152,.16);oval(107,-50,60,27,45,.28)
 oval(114,-19,61,26,167,.13)
 oval(171,43,35,62,99,.31,144,.12)
 fade(band(.31,.329,.355,.39,z),()=>{
  oval(-97,-77,20,33,221,-.48,52,.12)
  if(study>0)oval(-111,-85,5,5,43)
 })
}
function abdomen(z){
 const weight=band(.31,.34,.375,.403,z)
 for(let j=0;j<38;j++){
  const a=j*2.39+z*2.5,delta=Math.sqrt(j/38)
  const x=173*delta*cos(a),y=-36+delta*68*sin(a)
  oval(x,y,26+rnd()*12,14+rnd()*16,65+rnd()*46,sin(a),153,.18)
  oval(x+3,y,13+rnd()*7,9+rnd()*8,rnd()<.48?12:145,cos(a),64,.26)
 }
 both(side=>{
  oval(82,40+side*7,51,52,134,.35,150,.11)
  oval(84,46+side*7,39,33,77,.61,60,.13)
  oval(88,46+side*7,32,28,116,.69,60,.09)
  oval(73,40+side*7,20,22,173,.19,80,.19)
  oval(68,39+side*7,11,16,26,.17)
 })
 fade(weight,()=>liver(z))
}
function pelvis(z){
 const d=ramp(.422,.495,z)
 oval(0,0,189,119,138,0,97,.03)
 both(()=>{
  oval(119,59,86,67,62,-.51,141,.13)
  oval(111,73,77,32,69,-.38,88,.08)
  oval(137,-42,63,59,65,.51,144,.14)
  bone(116,8,35,74,.34)
  bone(131,-6,23+17*d,24+16*d,-.5)
  oval(68,-21,20,69,67,-.12,97,.12)
  oval(44,40,40,57,79,-.67,137,.12)
 })
 oval(0,-33,55,44,168,0,65,.15)
 oval(0,25,39,25,85,0,138,.12)
}
function chest(z){
 const lungs=band(.155,.195,.276,.353,z),belly=ramp(.273,.33,z),hips=ramp(.4,.468,z)
 const high=.96+.11*lungs-.08*hips
 at(0,0,1,high,0,()=>{
  oval(0,0,230,161,165,0,70,.029)
  oval(0,0,222,154,90,0,147,.018)
  both(()=>{
   oval(121,94,99,39,63,-.44,115,.055)
   oval(202,7,22,80,68,.06,105,.066)
   oval(84,-111,102,25,64,.28,150,.07)
   oval(45,-128,44,14,67,.13,145)
  })
  oval(0,0,185,119,148,0,45,.03)
  fade(belly,()=>abdomen(z))
  fade(lungs,()=>{
   both(s=>{
    air(s,z)
    for(let i=0;i<7;i++){
     const a=-1.18+i*.373,x=208*cos(a),y=131*sin(a)
     bone(x,y,7,12,a)
    }
   })
   bone(0,-126,17,9)
   oval(-7,-15,33,49,85,-.2,129,.2)
   oval(0,-23,14,18,4,0,151)
   fade(band(.202,.229,.278,.315,z),()=>{
    oval(22,-51,72,55,102,.46,158,.11)
    oval(1,-39,36,31,72,.6,133,.11)
    oval(47,-51,30,35,44,.7,91,.16)
    oval(43,-48,19,21,152,.52)
    oval(3,-79,19,17,17,.14,138)
   })
  })
  spine(67,1.04-.14*lungs)
  fade(hips,()=>pelvis(z))
  fade(band(.155,.175,.186,.223,z),()=>both(()=>{
   bone(181,-17,30,31);oval(193,7,25,54,67,.37,174,.09)
   bone(112,-86,43,8,-.4)
  }))
 })
}
function legs(t){
 const knee=band(.651,.71,.747,.781,t),foot=ramp(.913,.978,t),ankle=ramp(.816,.927,t)
 both(s=>{
  at(114,0,1,1+.3*foot,0,()=>{
   oval(0,0,103,116+47*foot,171,.08*s,65,.023)
   oval(0,1,92,106+35*foot,78,.07*s,109,.044)
   for(let j=0;j<8;j++){
    const a=PI*j/4+sin(t*16)*.42
    oval(cos(a)*60,sin(a)*69,24+sin(11*t+j)*9,38,60+rnd()*28,a,144,.105)
   }
   bone(-6,-19-20*ankle,27+19*knee,30+17*knee)
   oval(-34,13,9,9,12,.2,154)
   oval(14,31,12,9,24,.14,114)
   fade(knee,()=>bone(-17,-86,19,10,-.04))
   fade(ramp(.692,.765,t),()=>bone(51,11,16,21,.36))
   fade(foot,()=>{
    bone(-8,72,45,57)
    for(let i=0;i<4;i++)bone(-61+i*39,-88+5*i,13,34,.05)
   })
  })
 })
}
let previous=-1
function detail(level){
 const t=min(1,max(0,level))
 if(t===previous)return output
 seed=1926
 c.clearRect(0,0,354,354)
 c.save();c.translate(177,177);c.scale(354/512,354/512)
 fade(ramp(.134,.115,t),()=>head(t))
 fade(band(.1,.134,.15,.188,t),()=>neck(t))
 fade(band(.147,.189,.469,.521,t),()=>chest(t))
 fade(ramp(.461,.521,t),()=>legs(t))
 c.restore()
 c.globalCompositeOperation="source-atop"
 for(const [i,amount] of [.12,.18,.11].entries()){
  c.globalAlpha=amount
  c.drawImage(textures[i],-14-t*16,-21+sin(t*31)*7,398,398)
 }
 c.globalAlpha=1;c.globalCompositeOperation='source-over'
 out.fillStyle='black';out.fillRect(0,0,512,512)
 out.drawImage(layer,0,0,512,512);out.globalCompositeOperation="overlay";out.globalAlpha=.5;out.drawImage(layer,0,0,512,512);out.globalAlpha=1;out.globalCompositeOperation="source-over"
 previous=t
 return output
}

// A second field of view, in millimetres, for the matching 3D mannequin.
// Each station gives the relative height, horizontal centre, anterior offset
// and two radii. Interpolate between stations when dragging the plane.
const torso=[
 [0,0,0,6,8],[.014,0,1,62,74],[.045,0,5,76,96],[.08,0,14,72,93],
 [.106,0,17,60,78],[.13,0,-4,56,60],[.155,0,-7,65,61],
 [.17,0,-10,120,76],[.19,0,-10,190,96],[.21,0,-6,203,113],
 [.24,0,-2,194,124],[.27,0,0,178,125],[.31,0,0,158,118],
 [.34,0,1,147,111],[.4,0,6,137,102],[.45,0,5,154,112],
 [.48,0,2,165,116],[.511,0,3,160,119],[.54,0,3,165,100]
]
const limb=[
 [.18,177,-5,18,24],[.195,190,-6,51,52],[.214,205,-1,62,67],
 [.245,220,1,56,67],[.29,232,-4,49,60],[.344,247,-24,42,49],
 [.366,255,-27,38,44],[.398,268,-20,47,54],[.44,286,1,40,50],
 [.48,300,17,32,39],[.514,307,31,29,36],[.55,312,43,21,45],
 [.57,310,47,15,34],[.596,303,49,8,28],[.61,304,47,1,4]
]
const leg=[
 [.52,83,3,81,98],[.55,85,4,82,99],[.606,88,10,78,94],
 [.665,93,13,67,81],[.714,98,10,54,62],[.738,102,8,47,54],
 [.78,103,-13,52,61],[.81,105,-19,55,67],[.86,110,-12,42,55],
 [.92,110,-8,31,37],[.95,110,-11,34,41],[.964,111,12,39,69],
 [.976,112,54,43,115],[.987,113,68,46,127],[1,113,52,36,101]
]
function dimensions(rows,t){
 const i=rows.findIndex(s=>s[0]>=t)
 if(i<1)return rows[i===0?0:rows.length-1]
 const a=rows[i-1],b=rows[i],u=(t-a[0])/(b[0]-a[0])
 return a.map((v,j)=>v+u*(b[j]-v))
}
const field=sheet(512),f=field.getContext('2d')
function drawPlane(t){
 const main=detail(t)
 f.fillStyle='#000';f.fillRect(0,0,512,512)
 f.save();f.translate(256,256);f.scale(512/820,512/820)
 if(t<.52){
  const [,x,z,w,h]=dimensions(torso,t)
  const rx=188+32*ramp(.106,.134,t)+10*ramp(.153,.19,t),ry=222-36*ramp(.106,.134,t)-23*ramp(.153,.19,t)
  f.scale(w/rx,h/ry);f.drawImage(main,-256,-256-z*ry/h);f.scale(rx/w,ry/h)
 }else{
  const [,x,z,w,h]=dimensions(leg,t)
  for(const s of [-1,1]){
   const sx=w/103,sy=h/(116+47*ramp(.913,.978,t))
   f.drawImage(main,s===1?256:0,0,256,512,s*x-(128-s*14)*sx,-z-256*sy,256*sx,512*sy)
  }
 }
 if(t>=.18&&t<.61){
  const [,x,z,w,h]=dimensions(limb,t)
  c.clearRect(0,0,354,354)
  seed=271
  at(177,177,1,1,0,()=>{
   oval(0,0,147,152,152,0,48)
   oval(0,0,131,136,82,0,40)
   for(let j=0;j<5;j++){
    const a=tau*j/5
    oval(cos(a)*76,sin(a)*78,47,59,68,a,138,.12)
   }
   bone(-7,-8,38,42)
   if(t>.36)bone(68,-19,24,30)
  })
  for(const s of [-1,1])f.drawImage(layer,s*x-w*1.17,-z-h*1.17,w*2.34,h*2.34)
 }
 f.restore();return field
}
export function sweep(level,wide=false,year=2){
 if(study!==year){previous=-1;study=year}
 const t=min(1,max(0,level))
 return wide?drawPlane(t):detail(t)
}
