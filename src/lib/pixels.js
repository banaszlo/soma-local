// Display state is per series. The exported slices stay in source pixel order.
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const initial=s=>({index:Math.floor(s.frames.length/2),zoom:1,x:0,y:0,level:0,contrast:1,negative:false})
export function windowFor(series,state){
 const frame=series.frames[state.index]
 return {index:state.index,center:frame.center+frame.width*state.level,
   width:Math.max(1,frame.width/state.contrast),inverted:!!frame.inverted!==state.negative}
}
export function paint(source,series,state){
 const {rows,cols,frames}=series
 const {index,center,width,inverted}=windowFor(series,state)
 const pixels=frames[index].pixels
 if(source.width!==cols||source.height!==rows){source.width=cols;source.height=rows}
 const ctx=source.getContext('2d')
 const im=ctx.createImageData(cols,rows)
 const {data}=im
 const slope=(inverted?-255:255)/width,intercept=127.5-slope*center
 for(let i=0,j=0;i<pixels.length;i++,j+=4){
  data[j]=data[j+1]=data[j+2]=pixels[i]*slope+intercept
  data[j+3]=255
 }
 ctx.putImageData(im,0,0)
}
export function fit(canvas,source,series,state){
 const dpr=Math.min(devicePixelRatio||1,2)
 const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr)
 if(!w||!h)return
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const width=source.width*series.spacing[1],height=source.height*series.spacing[0]
 const size=Math.min(w/width,h/height)*state.zoom
 const dx=width*size,dy=height*size
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#03090b';ctx.fillRect(0,0,w,h)
 ctx.drawImage(source,(w-dx)/2+state.x*w,(h-dy)/2+state.y*h,dx,dy)
 return {left:(w-dx)/2+state.x*w,top:(h-dy)/2+state.y*h,width:dx,height:dy,dpr}
}
