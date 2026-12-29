// Run from the repository root with playwright-core available on NODE_PATH.
const { chromium, webkit } = require('playwright-core')
const { build } = require('../tools/reader/node_modules/esbuild')
const assert = require('node:assert/strict')
const path = require('node:path')

async function run(browserType, executablePath, code) {
  const b = await browserType.launch({executablePath})
  try {
    const p = await b.newPage()
    const requests=[],errors=[]
    p.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,200))})
    // Same non-opaque origin and worker policy as the app, fulfilled in memory.
    await p.route('https://reader.invalid/',r=>r.fulfill({contentType:'text/html',body:`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; worker-src blob:; connect-src 'none'"><input type="file" multiple>`}))
    await p.goto('https://reader.invalid/')
    p.on('request',req=>{ if (!req.url().startsWith('blob:')) requests.push(req.url()) })
    p.on('pageerror',e=>errors.push(e.message))
    // WebKit's Playwright offline emulation also denies local blob: URLs.
    await p.route(/^https?:/,r=>r.abort())
    if(browserType===chromium) await p.context().setOffline(true)
    const read=async names=>{
      await p.setInputFiles('input',names.map(n=>path.join('tests/fixtures',n)))
      return p.evaluate(async code=>new Promise((resolve,reject)=>{
        const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
        const worker=new Worker(url,{type:'module'})
        // Keep the worker URL live through startup for lazy module loads in WebKit.
        const clean=()=>{
          clearTimeout(timer)
          worker.terminate()
          URL.revokeObjectURL(url)
        }
        worker.onerror=e=>{clean();reject(Error('Worker: '+e.message+' line '+e.lineno+' col '+e.colno))}
        const timer=setTimeout(()=>{clean();reject(Error('Read timeout'))},20000)
        let progress
        worker.onmessage=({data})=>{
          if ('done' in data) {progress=data;return}
          clean()
          if (data.error) return reject(Error('Worker could not import files'))
          const {studies,issues,skipped} = data.result
          const summary=studies.map(({date,series})=>{
            const {sequence,frames,regular}=series[0]
            return [date,sequence,frames.length,regular,frames[0].pixels.length]
          })
          resolve({summary,issues,skipped,progress})
        }
        worker.postMessage([...document.querySelector('input').files])
      }),code)
    }
    const imported=await read(['all.zip'])
    assert.deepEqual(imported.summary,[2022,2024,2026].map(year=>[year+'-05-04','T2',48,true,240*240]))
    assert.deepEqual(imported.issues,[])
    assert.equal(imported.skipped,0)
    assert.deepEqual(imported.progress,{done:144,total:144})
    const mismatch=await read(['folder/MR000029','edges/other.dcm'])
    assert.deepEqual(mismatch.summary,[])
    assert.match(mismatch.issues[0],/conflicting/)
    const bad=await read(['edges/bad.zip'])
    assert.deepEqual(bad.summary,[])
    assert.match(bad.issues[0],/ZIP/)
    assert.deepEqual(requests,[])
    assert.deepEqual(errors,[])
    console.log('PASS',browserType.name(),'offline worker, 3 dates, 144 slices, mismatch and bad ZIP blocked, no network requests')
  } finally {await b.close()}
}
;(async()=>{
  const bundle=await build({entryPoints:['src/worker.js'],format:'esm',target:'es2022',platform:'browser',write:false,bundle:true,minify:true})
  const code=bundle.outputFiles[0].text
  await run(webkit,process.env.WEBKIT_PATH,code)
  await run(chromium,process.env.CHROMIUM_PATH,code)
})().catch(err=>{console.error(err);process.exitCode=1})
