// Intersect the actual display mesh with a horizontal plane. Link triangle
// segments by shared edge, without thresholds on the brightness of MRI pixels.
export function makeCut(geometry){
 const pos=geometry.attributes.position.array,indices=geometry.index.array
 const bins=new Map(),bin=y=>Math.floor(y/18)
 for(let i=0;i<indices.length;i+=3){
  const a=pos[3*indices[i]+1],b=pos[3*indices[i+1]+1],c=pos[3*indices[i+2]+1]
  const end=bin(Math.max(a,b,c))
  for(let n=bin(Math.min(a,b,c));n<=end;n++){
   if(!bins.has(n))bins.set(n,[])
   bins.get(n).push(i)
  }
 }
 return at=>{
  // The mesh grid uses sixteenths. Intersect strictly between vertex levels.
  const y=(Math.floor(at*16)+.5)/16
  const nodes=new Map()
  function edge(a,b){
   const key=Math.min(a,b)*65536+Math.max(a,b)
   if(!nodes.has(key)){
    const u=a*3,v=b*3,t=(y-pos[u+1])/(pos[v+1]-pos[u+1])
    nodes.set(key,{x:pos[u]+(pos[v]-pos[u])*t,z:pos[u+2]+(pos[v+2]-pos[u+2])*t,next:[]})
   }
   return nodes.get(key)
  }
  for(const i of bins.get(bin(y))||[]){
   const a=indices[i],b=indices[i+1],c=indices[i+2]
   const u=pos[a*3+1]>y,v=pos[b*3+1]>y,w=pos[c*3+1]>y
   if(u===v&&v===w)continue
   const first=u===v?edge(a,c):edge(a,b)
   const last=v===w?edge(a,c):edge(b,c)
   first.next.push(last);last.next.push(first)
  }
  const rings=[]
  for(const start of nodes.values()){
   if(start.visited)continue
   const ring=[]
   let p=start
   do{
    p.visited=true
    ring.push([p.x,p.z])
    p=p.next.find(q=>!q.visited)
   }while(p)
   const xs=ring.map(q=>q[0])
   // The separate arm contours belong to the guide. The donor was scanned
   // in a different pose. The complete image stays in the source viewer.
   if(Math.abs(Math.max(...xs)+Math.min(...xs))>400)continue
   if(ring.length>2)rings.push(ring)
  }
  return rings
 }
}

export function paintCut(ctx,rings,image,width,dx,dz){
 const c=ctx.canvas
 ctx.clearRect(0,0,c.width,c.height)
 if(!rings.length)return
 ctx.save()
 ctx.translate(c.width/2,c.height/2)
 ctx.scale(1.5,1.5)
 ctx.beginPath()
 for(const ring of rings){
  ctx.moveTo(ring[0][0],-ring[0][1])
  for(const [x,z] of ring)ctx.lineTo(x,-z)
  ctx.closePath()
 }
 ctx.fillStyle='#111f26';ctx.fill('evenodd')
 ctx.save()
 ctx.clip('evenodd')
 const h=width*image.height/image.width
 ctx.drawImage(image,dx-width/2,-dz-h/2,width,h)
 // Mark the NLM privacy cutouts in 3D. Neither the source image
 // nor any personal study is edited by this illustration.
 if(image.masked){
  const [x,w,rows]=image.station===1?[0,256,120]:image.station===3?[0,256,144]:[72,112,168]
  const left=dx-width/2+x*width/256,top=-dz-h/2
  const gap=new Path2D()
  gap.rect(left,top,w*width/256,rows*h/256)
  ctx.clip(gap)
  ctx.fillStyle='#32434a';ctx.fill(gap)
  const hatch=new Path2D()
  for(let i=-720;i<720;i+=13){hatch.moveTo(i,-240);hatch.lineTo(i+480,240)}
  ctx.strokeStyle='#52646a';ctx.lineWidth=2;ctx.stroke(hatch)
 }
 ctx.restore()
 ctx.strokeStyle='#00c8e3';ctx.lineWidth=5.5;ctx.lineJoin='round';ctx.stroke()
 ctx.restore()
}
