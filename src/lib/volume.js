import * as T from '../vendor/three.module.min.js'

// One grayscale sample in two channels so hardware interpolation also works on
// WebGL 2 devices without a linear floating point texture extension.
function intensityGrid(series, limit) {
  const { rows, cols, frames } = series
  let lo = Infinity, hi = -Infinity
  for (const { pixels } of frames) {
    if (!ArrayBuffer.isView(pixels) || pixels.length !== rows * cols) throw Error('Incomplete image data')
    for (let i = 0; i < pixels.length; ++i) {
      lo = Math.min(lo, pixels[i])
      hi = Math.max(hi, pixels[i])
    }
  }
  if (!Number.isFinite(hi - lo) || hi <= lo) throw Error('No image contrast for a 3D view')
  const count = frames.length
  const depth = Math.min(count, 384, limit)
  const scale = Math.min(1, limit / Math.max(cols,rows), Math.sqrt(12000000 / (cols * rows * depth)))
  const w = Math.max(1, Math.floor(cols * scale)), h = Math.max(1, Math.floor(rows * scale))
  const data = new Uint8Array(2 * w * h * depth)
  const factor = 65535 / (hi - lo)
  function pack(pixels, dest, dx, dy, start) {
    for (let y = 0; y < dy; ++y) {
      const row = Math.floor((y + .5) * rows / dy) * cols
      for (let x = 0; x < dx; ++x) {
        const value = Math.round((pixels[row + Math.floor((x + .5) * cols / dx)] - lo) * factor)
        dest[start++] = value >> 8
        dest[start++] = value & 255
      }
    }
  }
  for (let i = 0; i < depth; ++i) {
    pack(frames[Math.floor((i + .5) * count / depth)].pixels, data, w, h, i * w * h * 2)
  }
  const voxels = new T.Data3DTexture(data,w,h,depth)
  // The cut plane always comes from the full-size source slice, even in a
  // stack downsampled to fit the 24 MB texture budget.
  const slice = new T.DataTexture(new Uint8Array(2 * rows * cols), cols, rows)
  for (const tex of [voxels, slice]) {
    tex.format = T.RGFormat
    tex.minFilter = tex.magFilter = T.LinearFilter
    tex.unpackAlignment = 1
    tex.needsUpdate = true
  }
  function select(index) {
    pack(frames[index].pixels, slice.image.data, cols, rows, 0)
    slice.needsUpdate = true
  }
  // Use the common intensity at the field corners as the transparent level.
  // This keeps background air transparent when the grayscale is reversed.
  const edges = frames.flatMap(({pixels:p})=>[p[0],p[cols-1],p[p.length-cols],p[p.length-1]])
  const air = edges.sort((a,b)=>a-b)[Math.floor(edges.length/2)]
  return { voxels, slice, select, lo, span: hi - lo, air: (air-lo)/(hi-lo) }
}

const vertexShader = `
out vec3 entry;
void main(){
  entry = position + 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`

// Ray integration inside the physically proportioned box. The order of the
// source pixels is untouched. No guessed organ labels or left/right markers.
const fragmentShader = `
precision highp sampler3D;
in vec3 entry;
out vec4 color;
uniform sampler3D voxels;
uniform sampler2D slice;
uniform float plane, air, toneScale, toneBias, stepSize;
uniform vec3 ray, size;
uniform bool inverted;
const vec3 bg = vec3(7.,13.,18.)/255.;

float sampleRG(vec2 v) {
  return dot(v,vec2(256.,1.)/257.);
}
float displayValue(float v) {
  float s = clamp(v * toneScale + toneBias, 0., 1.);
  return inverted ? 1.-s : s;
}
float signalAt(vec3 p) {
  return sampleRG(texture(voxels,p.xzy).rg);
}
void main() {
  vec3 end = (step(vec3(0.),ray)-entry)/ray;
  float distance = min(end.x,min(end.y,end.z));
  float t = (plane - entry.y)/ray.y;
  vec2 uv = (entry + t*ray).xz;
  vec2 edge = min(uv, 1.-uv) / max(fwidth(uv),vec2(.000001));
  float inset = min(edge.x,edge.y);
  if (t > distance) discard;
  if (t >= 0.) {
    float s = displayValue(sampleRG(texture(slice,uv).rg));
    vec3 surface = vec3(s);
    vec3 border = vec3(.07,.87,.91);
    surface += border * .18 * exp(-.23*max(inset,0.));
    color = vec4(mix(border,surface,smoothstep(.9,2.1,inset)),1.);
    return;
  }
  // Fade out empty space. A local gradient shades only sampled signal.
  vec3 rgb = vec3(0.);
  float alpha = 0.;
  float dt = max(stepSize, distance/288.);
  vec3 p = entry + ray*dt*.5;
  vec3 light = normalize(vec3(-.6,.76,.44));
  vec3 offset = light * .01 / size;
  for (int i=0; i<288; ++i) {
    if (float(i)*dt >= distance || alpha > .995) break;
    float raw = signalAt(p);
    float s = abs(raw-air);
    if (s > .09) {
      float gradient = clamp((s - abs(signalAt(p+offset)-air))*1.6,-.36,.74);
      float density = 1.8*smoothstep(.09,.48,s) + 10.*smoothstep(.46,.79,s) + 21.*smoothstep(.78,.94,s);
      float opacity = 1. - exp(-dt*density);
      vec3 tissue = mix(vec3(.020,.150,.218),vec3(.89,.967,.99),displayValue(raw));
      float depth = dot((p-.5)*size, -ray*size);
      float shading = .69 + .46 * depth + .37 * (p.y-.5) + gradient;
      rgb += (1.-alpha)*opacity*tissue*shading;
      alpha += (1.-alpha)*opacity;
    }
    p += ray*dt;
  }
  color = vec4(rgb + (1.-alpha)*bg,1.);
}`

export function createVolume(canvas, series, options) {
  const { frames, rows, cols, step, spacing } = series
  if (!series.regular || frames.length < 3 || ![cols,rows].every(n=>Number.isSafeInteger(n)&&n>0&&n<=4096)
      || ![step,spacing?.[0],spacing?.[1]].every(n=>Number.isFinite(n)&&n>0)) {
    throw Error('3D requires evenly spaced images with known dimensions')
  }
  const gl = canvas.getContext('webgl2', { alpha:false, antialias:false })
  if (!gl || gl.isContextLost() || Math.max(cols,rows) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
    throw Error('WebGL 2 is unavailable for this scan')
  }
  const grid = intensityGrid(series, gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))
  const renderer = new T.WebGLRenderer({canvas, context:gl, alpha:false})
  renderer.setClearColor(0x070d12,1)
  renderer.debug.onShaderError = ()=>{throw Error('Volume shader unavailable')}
  const size = new T.Vector3(cols*spacing[1], frames.length*step, rows*spacing[0])
  size.divideScalar(Math.max(size.x,size.y,size.z))
  const diagonal = Math.hypot(size.x,size.z)
  const uniforms = {
    voxels:{value:grid.voxels}, slice:{value:grid.slice}, size:{value:size},
    ray:{value:new T.Vector3()}, plane:{value:2}, toneScale:{value:1}, toneBias:{value:0},
    inverted:{value:false}, air:{value:grid.air}, stepSize:{value:1/225}
  }
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.1,9)
  const material = new T.ShaderMaterial({glslVersion:T.GLSL3, vertexShader, fragmentShader, uniforms})
  const mesh = new T.Mesh(new T.BoxGeometry(), material)
  mesh.scale.copy(size)
  scene.add(mesh)
  const state = {index:-1,showPlane:true}
  let yaw = -.49, pitch = .50, zoom = 1, pending = 0, settle = 0, disposed = false
  function render(moving=false) {
    if (disposed) return
    const w=canvas.clientWidth, h=canvas.clientHeight
    if (!w || !h) return
    const pixelRatio = Math.min(devicePixelRatio, Math.sqrt((moving?265000:1300000)/(w*h)))
    const rw=Math.max(1,Math.round(w*pixelRatio)),rh=Math.max(1,Math.round(h*pixelRatio))
    if (canvas.width!==rw || canvas.height!==rh) renderer.setSize(rw,rh,false)
    const extent = Math.max(diagonal*h/w, size.y*Math.cos(pitch)+diagonal*Math.sin(pitch))
    const half = .536*extent/zoom
    camera.left = -half*w/h
    camera.right = -camera.left
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
    camera.position.setFromSphericalCoords(3, Math.PI/2-pitch, yaw)
    camera.lookAt(0,0,0)
    const ray = uniforms.ray.value.copy(camera.position).normalize().negate().divide(size)
    for (const key of ['x','z']) if (Math.abs(ray[key])<.000001) ray[key]=.000001
    uniforms.stepSize.value = moving ? 1/105 : 1/225
    renderer.render(scene,camera)
  }
  function request() {
    if (disposed) return
    if (!pending) pending=requestAnimationFrame(()=>{pending=0;render(true)})
    clearTimeout(settle)
    settle=setTimeout(()=>render(),145)
  }
  function update(patch) {
    if (disposed) return
    const prev = state.index
    Object.assign(state,patch)
    if (!Number.isFinite(state.index)) throw Error('Missing slice index')
    const index = state.index = Math.min(frames.length-1,Math.max(0,Math.round(state.index)))
    if (prev!==index) grid.select(index)
    const frame = frames[index]
    const width = Math.max(1,state.width ?? frame.width ?? grid.span)
    uniforms.toneScale.value = grid.span/width
    uniforms.toneBias.value = .5+(grid.lo-(state.center ?? frame.center ?? (grid.lo+grid.span*.5)))/width
    uniforms.inverted.value = !!(state.inverted ?? frame.inverted)
    uniforms.plane.value = state.showPlane ? (index+.5)/frames.length : 2
    request()
  }
  function reset(){
    yaw=-.49
    pitch=.50
    zoom=1
    request()
  }
  function magnify(ratio) {
    zoom=Math.min(5,Math.max(.5,zoom*ratio))
    request()
  }
  const pointers = new Map(), controller=new AbortController()
  const previous = {touchAction:canvas.style.touchAction,cursor:canvas.style.cursor}
  Object.assign(canvas.style,{touchAction:'none',cursor:'grab'})
  function listen(type, fn) {canvas.addEventListener(type,fn,{signal:controller.signal,passive:false})}
  listen('pointerdown', e=>{
    if (e.button!==0) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,[e.clientX,e.clientY])
    canvas.style.cursor='grabbing'
  })
  listen('lostpointercapture', e=>{
    pointers.delete(e.pointerId)
    if (!pointers.size) canvas.style.cursor='grab'
  })
  listen('pointermove', e=>{
    if (!pointers.has(e.pointerId)) return
    const [x,y]=pointers.get(e.pointerId)
    const dx=e.clientX-x,dy=e.clientY-y
    pointers.set(e.pointerId,[e.clientX,e.clientY])
    if (pointers.size===2) {
      const [u,v]=[...pointers].find(([id])=>id!==e.pointerId)[1]
      magnify(Math.max(4,Math.hypot(e.clientX-u,e.clientY-v))/Math.max(4,Math.hypot(x-u,y-v)))
    } else {
      yaw -= dx*.009
      pitch = Math.max(.075,Math.min(1.55,pitch + dy*.008))
      request()
    }
  })
  listen('wheel', e=>{
    e.preventDefault()
    e.stopPropagation()
    magnify(Math.exp(-Math.max(-120,Math.min(120,e.deltaY))*.0023))
  })
  listen('dblclick', reset)
  listen('webglcontextrestored', request)
  const resize=new ResizeObserver(request)
  resize.observe(canvas)
  function dispose() {
    if (disposed) return
    disposed=true
    controller.abort()
    pointers.clear()
    Object.assign(canvas.style,previous)
    resize.disconnect()
    cancelAnimationFrame(pending)
    clearTimeout(settle)
    mesh.geometry.dispose()
    material.dispose()
    grid.voxels.dispose()
    grid.slice.dispose()
    renderer.clear()
    renderer.dispose()
  }
  try {
    update(options)
    render()
  } catch (error) {
    dispose()
    throw error
  }
  return {update,reset,zoom:magnify,dispose}
}
