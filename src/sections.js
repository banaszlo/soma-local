// Imaginary MRI-style illustrations. Every shape and texture is generated here.
// No external images, medical records, scanner data, or model weights are used.
const N=512, size=N*N
function rng(seed){
  let x=seed
  return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}
}
function noise(seed,scale){
  const rand=rng(seed), m=N/scale+1
  const p=Float32Array.from({length:m*m},()=>rand()*2-1), out=new Float32Array(size)
  for(let y=0;y<N;y++){
    let b=y/scale%1;b*=b*(3-2*b)
    for(let x=0;x<N;x++){
      const i=Math.floor(y/scale)*m+Math.floor(x/scale)
      let a=x/scale%1;a*=a*(3-2*a)
      out[y*N+x]=(p[i]*(1-a)+p[i+1]*a)*(1-b)+(p[i+m]*(1-a)+p[i+m+1]*a)*b
    }
  }
  return out
}
function field(seed,...weights){
  const out=new Float32Array(size)
  for(let j=0;j<weights.length;j++){
    const a=noise(seed+j*197,2<<j)
    for(let i=0;i<size;i++)out[i]+=a[i]*weights[j]
  }
  return out
}
const make=()=>{const cv=document.createElement('canvas');cv.width=cv.height=N;return cv}
function tools(c){
  const shade=v=>'rgb('+v+','+v+','+v+')'
  const draw=(p,v,w=0,s=0)=>{
    if(v!=null){c.fillStyle=shade(v);c.fill(p)}
    if(w){c.lineWidth=w;c.strokeStyle=shade(s);c.stroke(p)}
  }
  c.lineJoin=c.lineCap='round'
  return {
    path:(d,v,w,s)=>draw(new Path2D('M'+d),v,w,s),
    line:(d,w,v)=>draw(new Path2D('M'+d),null,w,v),
    oval:(x,y,rx,ry,v,w,s,rotate=0)=>{
      const p=new Path2D()
      p.ellipse(x,y,rx,ry,rotate,0,Math.PI*2);draw(p,v,w,s)
    }
  }
}
function sinus(c,year,z){
  const {path:P,line:L,oval:E}=tools(c)
  // Coronal cut. Sides are slightly asymmetric before signal distortion.
  P('19 -5 L8 190 Q18 310 41 392 L112 520 H402 L487 362 Q507 265 509 150 L494 -5',143,7,48)
  P('39 -6 L29 192 Q41 327 68 400 L136 520 H376 L469 367 Q489 278 487 133 L475 -5',62,4,125)
  E(255,454,111,52,40,9,147)
  E(258,496,89,87,104,4,45)
  for(let side=0;side<2;side++){
    c.save()
    if(side){c.translate(513,4);c.scale(-1.01,.99)}
    // Buccal fat, jaw, tongue and molars.
    P('22 234 Q39 254 44 311 Q70 343 109 327 L136 426 Q105 466 74 408 Q37 350 22 234',159,4,63)
    P('19 191 Q49 203 77 236 Q52 298 96 361 L85 403 Q31 343 19 191',83,3,44)
    for(let j=0;j<4;j++)L((26+j*8)+' 232 Q'+(38+j*7)+' 330 '+(79+j*5)+' 374',1,137)
    P('85 339 Q167 373 230 352 Q258 348 260 390 L189 400 Q174 444 108 420 L84 378Z',142,8,28)
    P('94 435 Q171 424 184 471 L183 525 H130 Q106 487 94 435',136,11,26)
    for(let j=0;j<2;j++){
      c.save();c.translate(120+j*37,401+j*5);c.rotate(-.07)
      P('-14 9 Q-14 -7 -8 -22 Q-4 -28 0 -7 Q7 -34 11 -19 Q21 6 13 19 Q7 23 -10 19 Q-16 17 -14 9',18,3,60)
      E(2,1,6,9,38)
      P('-10 29 Q-6 24 10 29 Q24 40 14 67 Q11 78 7 63 L3 52 Q-5 75 -9 63 Q-19 39 -10 29',21,2,65)
      c.restore()
    }
    E(113,477,6,9,45)
    E(77,344,6,7,29,2,106)
    E(91,379,6,4,36)
    L('59 288 Q61 318 84 342 Q100 351 95 372',3,113)
    E(65,305,5,8,47,2,128,-.23)
    E(92,317,4,5,32)
    P('40 206 Q54 190 73 202 L94 211 Q77 237 58 256 Z',50,5,29)
    P('52 211 L68 207 L72 223 L57 238Z',139)
    L('119 422 Q167 432 178 421',3,193)
    for(let k=0;k<8;k++)L((187+k*8)+' 514 Q206 477 250 '+(445+k*6),1,73)
    // Anterior cranial fossa and temporal muscle.
    P('42 -6 L59 77 L102 105 L181 90 Q236 58 258 104 L258 -6',15,8,138)
    P('63 -6 Q78 54 143 49 Q193 42 204 72 Q249 116 247 26 L247 -6',166,5,50)
    P('156 37 Q182 42 195 36 Q213 33 204 60 L172 43Z',26,6,41)
    P('81 -6 Q80 24 99 30 Q124 40 118 16 Q132 44 156 32 Q172 28 158 15 Q189 42 199 21 Q211 31 208 47 Q203 71 224 80 Q242 83 246 58 L247 -6',108,4,150)
    P('89 -6 Q87 15 98 18 Q106 18 105 -4 L124 -4 Q148 24 148 15 L131 -4 L156 -4 Q184 22 188 3 L186 -5 L211 -5 L218 21 Q222 57 231 63 L234 17 L243 -4',78)
    L('194 4 Q197 15 219 30',3,151)
    P('37 10 Q51 96 77 136 L66 217 L34 194 L20 61',70,6,32)
    E(39,110,4,27,42,2,129,-.15)
    // Ethmoidal cells, nasal passages and turbinate scrolls.
    P('204 94 Q236 70 258 102 L258 361 L197 356 L188 295 L207 173Z',15,5,99)
    for(const [x,y,a,b] of [[224,112,11,15],[243,132,9,20],[219,148,13,16],[231,168,12,16],[215,194,16,19],[235,204,11,24]])
      E(x,y,a,b,11,3,129,.2)
    for(const [x,y,a,b] of [[232,246,14,34],[222,319,17,24]]){
      E(x,y,a,b,123,3,174,-.3)
      L((x-13)+' '+(y-b-9)+' q-4 38 14 '+(b+10)+' q11 6 6 -9',5,23)
      L((x-16)+' '+(y-b-7)+' q-4 38 14 '+(b+9),2,152)
    }
    P('210 219 Q210 267 197 299 Q164 332 196 350 Q105 347 76 281 Q91 233 125 205Z',96,7,31)
    // Orbit rim, retro-orbital fat, muscles and fluid-filled globe.
    P('65 136 Q66 71 130 74 Q212 67 210 141 L196 213 Q138 226 91 215 Q65 194 65 136Z',161,11,27)
    for(const [x,y,a,b,t] of [[137,92,23,6,-.1],[142,205,20,6,.12],[200,152,5,20,0],[79,153,5,21,-.14]])
      E(x,y,a,b,59,1,122,t)
    L('91 202 Q122 187 109 128 Q90 96 140 88',2,80)
    E(123,181,9,7,60)
    E(175,106,9,5,74,1,90,-.3)
    L('90 116 L101 154 Q106 172 114 196 M184 93 L170 122 L178 173 L156 206',2,91)
    E(173,184,9,6,68)
    L('102 216 Q101 232 124 237 Q147 244 177 218',2,119)
    E(144,144,49-z*z*.85,47-z*z*.84,219,5,48)
    if(z<0)E(144,144,15+z,17+z,138,3,171)
    // The thin bright lining follows the sinus floor.
    c.save()
    c.translate(141,291)
    c.scale(1-z*z*.009,1-z*z*.007)
    c.translate(-141,-291)
    const lining='93 229 Q108 218 143 222 Q185 223 194 209 Q209 198 201 237 Q189 258 197 284 Q207 331 178 345 Q149 358 114 332 Q81 302 81 265 Q81 243 93 229Z'
    P(lining,6,17,21);P(lining,6,7,137)
    E(135,221,6,6,51,2,133)
    if(!side){
      const R=[11,16.5,22][year],r=Math.sqrt(Math.max(0,R*R-23*z*z))
      if(r>0)E(159,349-r*.82,r,r,222,2,179)
    }
    c.restore()
    c.restore()
  }
  L('256 85 Q247 152 258 201 Q261 283 253 356',11,114)
  L('256 85 Q247 152 258 201 Q261 283 253 356',4,35)
  L('198 358 Q237 368 285 363 T311 355',6,52)
  L('202 393 Q251 380 309 397',5,60)
  E(238,420,12,8,154)
  const R=[11,16.5,22][year], r=Math.sqrt(Math.max(0,R*R-23*z*z))
  return {x:159,y:291+(58-r*.82)*(1-z*z*.007),r:r*(1-z*z*.009)}
}
function gall(c,year,z){
  const {path:P,line:L,oval:E}=tools(c)
  // Axial upper right abdomen in a small field of view.
  P('-5 122 Q118 22 302 8 Q397 -10 522 15 V523 H-5',159,6,40)
  P('-5 165 Q93 80 240 57 Q412 25 522 70 V523 H-5',128,16,67)
  P('-5 177 Q179 68 267 74 Q438 58 522 81 V523 H-5',135,4,42)
  for(const [x,y,a,b,t] of [[15,130,38,12,-.57],[90,93,42,10,-.31],[173,65,41,12,-.19],[298,49,66,21,-.10],[446,46,57,20,.17]])
    E(x,y,a,b,74,3,106,t)
  L('51 100 Q80 81 131 62 T209 37 Q248 29 255 20',1.7,85)
  L('175 31 Q187 48 224 31 L235 18',1,99)
  L('311 23 Q381 11 408 28 Q437 38 478 25 L487 11',2,117)
  // Posterior soft tissue, vertebral body, marrow, spinal canal and vessels.
  P('-5 508 Q64 432 178 421 L317 380 L515 305 V520 H-5',72,5,45)
  for(let i=0;i<5;i++)L('28 '+(515+i*9)+' Q134 '+(395+i*11)+' 285 '+(452+i*9),2,124)
  E(354,477,59,101,63,4,147,.14)
  E(280,498,40,69,55,2,144,.37)
  L('269 513 Q298 447 317 439 Q337 421 340 402',3,153)
  P('342 500 L368 486 Q396 432 414 430 Q380 382 412 351 Q439 330 501 335 L530 351 V521 L505 521 L480 450 Q446 435 433 486 L396 520Z',139,10,39)
  E(471,389,62,47,114,4,85,.1)
  L('433 385 Q474 394 457 434 M458 399 L475 389',6,67)
  E(470,467,22,18,202,5,47)
  E(473,470,11,8,66)
  E(485,303,26,27,19,4,96)
  E(408,302,33,18,25,4,114,.25)
  E(366,334,7,9,38)
  E(370,326,5,5,182)
  L('422 309 Q386 314 339 349 Q304 372 252 369',11,26)
  // Right kidney with a bright collecting system.
  c.save()
  c.translate(209,379+z*2);c.rotate(-.08)
  const kidney='-103 -42 C-46 -89 29 -94 74 -73 Q111 -53 98 -24 C79 -12 32 -17 22 -2 C-6 28 76 18 70 40 C57 68 25 77 -53 69 Q-117 66 -126 24 Q-132 -11 -103 -42Z'
  P(kidney,106,5,55)
  P('-62 -26 Q-37 -66 56 -47 L78 -29 Q33 -26 22 -10 L44 28 Q18 61 -39 31 Q-113 16 -62 -26',155,2,117)
  for(let i=0;i<11;i++){
    const a=1+i*.404
    E(-16+84*Math.cos(a),53*Math.sin(a),12,16,132,2,121,a-.7)
  }
  for(const [x,y] of [[-60,-19],[-5,-38],[-52,27],[9,36],[40,-43]]){
    L('62 -12 Q-10 5 '+x+' '+y,6,192)
    E(x,y,7,7,184)
  }
  E(-6,-8,12,8,37)
  E(17,11,9,6,43)
  c.restore()
  // Liver and portal branches.
  P('-20 187 Q108 89 255 78 L330 82 Q364 101 405 99 C501 76 516 105 513 148 Q479 167 427 156 Q378 146 361 190 Q351 211 368 249 Q391 285 337 311 Q301 326 238 307 Q181 291 136 341 Q110 368 72 411 L-19 479Z',83,3,49)
  for(const [d,w] of [
    ['337 209 Q304 200 255 171 Q224 157 162 178 Q114 193 42 264',11],
    ['189 170 Q140 153 94 163 L61 175',4],
    ['183 171 Q141 169 68 212 L15 223',4],
    ['128 196 Q108 215 107 233 Q92 263 23 297',5],
    ['164 174 Q197 128 204 114',4],
    ['241 166 Q233 151 235 123 Q209 153 153 147',4],
    ['262 170 Q285 128 354 140 Q394 145 424 125',8],
    ['328 143 Q315 122 281 124 L248 111',4],
    ['201 282 Q159 285 87 313 Q56 330 24 377',8],
    ['137 295 Q103 281 33 331',4],
    ['81 316 Q66 361 18 413',4],
    ['67 307 Q63 287 3 307',4],
    ['333 266 Q300 278 274 265',7]
  ]){
    L(d,w+3,119)
    L(d,w,39)
  }
  for(const [x,y,r] of [[34,260,5],[74,274,9],[110,200,4],[114,294,6],[193,133,5],[211,192,6],[305,109,4],[282,159,5],[260,294,5],[122,313,8],[23,353,7],[185,300,4],[338,179,8],[325,242,5],[54,227,4],[322,277,9],[57,341,3],[200,166,4],[315,150,6],[331,213,3]])
    E(x,y,r*1.22,r,26,1.8,121,-.4)
  // Gastric and pancreatic margins with ducts, duodenum and arterial flow voids.
  P('411 257 Q382 246 384 215 Q381 196 410 188 Q457 191 458 222 Q486 226 528 215 L533 251 C510 253 474 247 442 260 Q414 282 411 257Z',104,6,75)
  L('395 227 Q420 206 440 224 T527 231',4,189)
  E(458,269,14,12,25,4,92)
  E(466,208,15,12,16,4,98)
  E(408,161,22,16,24,5,96)
  P('496 91 Q481 148 440 141 Q377 130 371 174 Q363 205 379 210 Q400 218 402 188 Q406 162 432 172 Q464 203 490 196 Q528 179 531 143 L536 81',71,4,122)
  P('529 116 Q465 174 423 155 Q401 142 385 170 L386 190 L400 166 Q425 152 448 169 Q474 190 527 168Z',191,5,108)
  for(let i=0;i<4;i++)L((478+i*10)+' 185 l8 -26',3.3,95)
  E(368,252,11,9,42)
  E(391,266,16,13,38)
  E(356,227,7,14,190)
  // Fluid-filled lumen with a mural nodule. Absence at baseline is explicit.
  const a=-.42+.016*z, cx=237+z*2,cy=229-z*1.7
  const sx=1-.009*z*z, sy=1-.022*z*z
  c.save();c.translate(cx,cy);c.rotate(a);c.scale(sx,sy)
  const lumen='-102 -14 C-92 -55 -36 -59 17 -38 C55 -22 76 -17 98 -11 Q124 -7 132 10 L124 14 Q114 4 96 5 C71 6 36 27 7 39 C-59 65 -114 37 -102 -14Z'
  P(lumen,212,15,124);P(lumen,220,7,51)
  P('-92 -4 Q-79 -50 -32 -44 Q-63 -32 -64 -10 Q-70 25 -36 38 Q-94 32 -92 -4',205)
  const extent=Math.sqrt(Math.max(0,10.5**2-16*z*z))
  const r=year===0?0:extent,x=-38,y=46-extent*.75
  if(r)E(x,y,r,r*.98,40,2,77)
  c.restore()
  return {x:cx+x*sx*Math.cos(a)-y*sy*Math.sin(a),y:cy+x*sx*Math.sin(a)+y*sy*Math.cos(a),r}
}
const cache=new Map()
let fields
function render(kind,year,z){
  const face=kind==='sinus',f=fields[face?0:1],rand=rng(33231+73*year+z)
  const canvas=make(),c=canvas.getContext('2d',{willReadFrequently:true})
  const feature=(face?sinus:gall)(c,year,z)
  const source=c.getImageData(0,0,N,N).data,result=c.createImageData(N,N)
  const signal=new Float32Array(size)
  let distance=Infinity,x=0,y=0
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=j*N+i
    const u=Math.max(0,Math.min(N-1.01,i+f.x[k]+z*f.d[k]))
    const v=Math.max(0,Math.min(N-1.01,j+f.y[k]+z*f.e[k]))
    const a=4*((v|0)*N+(u|0)),tx=u%1,ty=v%1
    signal[k]=((1-tx)*source[a]+tx*source[a+4])*(1-ty)+((1-tx)*source[a+4*N]+tx*source[a+4*N+4])*ty
    const d=(u-feature.x)**2+(v-feature.y)**2
    if(d<distance){x=i;y=j;distance=d}
  }
  for(let k=0;k<size;k++){
    const j=Math.floor(k/N),i=k%N
    const a=j>1&&j<N-2&&i>1&&i<N-2?
      (signal[k]*4+(signal[k-1]+signal[k+1]+signal[k-N]+signal[k+N])*2+signal[k-N-1]+signal[k+N-1]+signal[k-N+1]+signal[k+N+1]+
       (signal[k-2]+signal[k+2]+signal[k-2*N]+signal[k+2*N])*.6)/18.4:
      signal[k]
    const g=rand()+rand()+rand()-1.5
    const s=a*(1+f.t[k]-.00000145*((i-256)**2+(j-256)**2)) + Math.min(1,a*.015)*f.h[k]+g*9
    result.data[k*4]=result.data[k*4+1]=result.data[k*4+2]=Math.max(3,Math.abs(s))
    result.data[k*4+3]=255
  }
  c.putImageData(result,0,0)
  return {canvas,x:x/N,y:y/N,r:feature.r/N}
}
export function section(kind,year,slice=0){
  if(!['sinus','gall'].includes(kind)||![0,1,2].includes(year)||!Number.isInteger(slice)||Math.abs(slice)>5)throw RangeError('Unknown demo section')
  if(!fields)fields=[150,3169].map(n=>({
    x:field(n,.5,.75,.85,1.5,2.3,3.8),y:field(n+40,.5,.75,.85,1.5,2.3,3.8),
    d:field(n+71,0,.03,.04,.12,.43,.75),e:field(n+23,0,.03,.04,.12,.43,.75),
    t:field(n+1726,.02,.026,.037,.046,.039,.08,.105),
    h:field(n+82,10,7,5,4,4,2)
  }))
  const key=kind+'-'+year+'-'+slice
  if(!cache.has(key))cache.set(key,render(kind,year,slice))
  return cache.get(key)
}
export async function prepare(){
  for(const kind of ['sinus','gall'])for(let year=0;year<3;year++)section(kind,year)
}
