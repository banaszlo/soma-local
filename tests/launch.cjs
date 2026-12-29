// Run from the project root, optionally pointing to an extracted download.
const {chromium,webkit}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const {readFileSync}=require('node:fs')
const assert=require('node:assert/strict')
const root=path.resolve(process.argv[2]||'.')
const url=pathToFileURL(path.join(root,'Open Soma.html')).href
const prompts=readFileSync(path.join(root,'START-HERE.md'),'utf8').split('```text\n').slice(1).map(s=>s.split('\n```')[0])
assert.equal(prompts.length,3)
for(const name of ['AGENTS.md','CLAUDE.md'])assert.match(readFileSync(path.join(root,name),'utf8'),/START-HERE.md/)
async function run(engine,executablePath){
 const browser=await engine.launch({executablePath,args:engine===chromium?['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']:[]})
 try{
  const p=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce'})
  const errors=[],network=[]
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route(/^https?:/,r=>{network.push(r.request().method());return r.abort()})
  // Never touch the system clipboard during a test.
  await p.addInitScript(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
    if(window.denyCopy)throw new Error('Permission denied')
    window.copied=text
   }}})
  })
  const capture=async name=>{
   if(process.env.ATLAS_SHOTS)await p.screenshot({path:path.join(process.env.ATLAS_SHOTS,engine.name()+'-launch-'+name+'.png'),fullPage:true})
  }
  await p.goto(url)
  await p.waitForFunction(()=>document.querySelector('img').naturalWidth>0)
  await capture('desktop')
  await p.locator('.choice').filter({hasText:'Explore the example'}).click()
  await p.waitForSelector('body[data-ready=yes]')
  assert.equal(await p.locator('#organList .entryButton').count(),9)
  await p.locator('#organList .entryButton').filter({hasText:'Liver'}).click()
  await p.waitForFunction(()=>document.querySelector('#landmark').innerText==='Outline')
  await p.click('#aboutBody button')
  assert.match(await p.innerText('#details'),/Anthropic.*OpenAI/)
  await p.click('#close')
  const ruler=p.locator('#ruler')
  const original=await ruler.getAttribute('aria-valuenow')
  await ruler.press('ArrowUp')
  assert.equal(+await ruler.getAttribute('aria-valuenow'),original-1)
  await p.goto(url)
  await p.locator('.choice').filter({hasText:'Open my MRI'}).click()
  await p.waitForSelector('#start:visible')
  assert.match(await p.innerText('#start'),/Claude Code.*Codex.*leave your computer/)
  await p.waitForSelector('[data-pick=folder]:visible')
  const [dialog]=await Promise.all([p.waitForEvent('filechooser'),p.click('[data-pick=files]')])
  await dialog.setFiles(path.join(root,'dist/example.zip'))
  await p.waitForSelector('#desk:visible')
  await p.click('[data-mode=compare]')
  assert.equal(await p.locator('.caption strong').count(),2)
  await p.goto(url)
  await p.setViewportSize({width:390,height:844})
  await capture('phone')
  await p.click('#build')
  assert.equal(await p.locator('[name=route]').count(),3)
  for(const [i,id] of ['local','claude','codex'].entries()){
   const prompt=prompts[i]
   await p.check('[value='+id+']')
   assert.equal(await p.inputValue('#message'),prompt)
   assert.equal(await p.innerText('#feedback'),'')
   const note=await p.innerText('#notice')
   if(i){
    const provider=i===1?'Anthropic':'OpenAI'
    assert(note.includes('Data leaves your computer')&&note.includes(provider)&&note.includes('Reports'))
    assert(prompt.includes(provider)&&prompt.includes('explicit permission'))
   }else{
    assert(note.includes('offline')&&prompt.includes('offline'))
   }
   for(const width of [320,390,768,860,1024,1360,1440]){
    await p.setViewportSize({width,height:844})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout at '+width)
    assert(await p.evaluate(()=>document.querySelector('#notice').getBoundingClientRect().bottom<document.querySelector('#copy').getBoundingClientRect().top))
    if(width===390||width===1360)await capture(id+'-'+width)
   }
   await p.evaluate(()=>window.denyCopy=false)
   await p.click('#copy')
   await p.waitForSelector('#feedback:text("Copied")')
   assert.equal(await p.evaluate(()=>window.copied),prompt)
   await p.evaluate(()=>window.denyCopy=true)
   await p.click('#copy')
   await p.waitForSelector('#feedback:text("selected")')
   assert.equal(await p.locator('#message').evaluate(t=>t.value.slice(t.selectionStart,t.selectionEnd)),prompt)
  }
  await p.click('#back')
  assert(await p.isVisible('#home'))
  await p.click('#build')
  assert.equal(await p.inputValue('#message'),prompts[0])
  assert.equal(await p.innerText('#feedback'),'')
  assert.deepEqual(network,[])
  assert.deepEqual(errors,[])
  console.log('PASS',engine.name(),'offline entry, liver slider, file selection, ZIP compare, 3 AI routes, prompts, notices, clipboard fallback, seven widths')
 }finally{await browser.close()}
}
;(async()=>{
 await run(chromium,process.env.CHROMIUM_PATH)
 await run(webkit,process.env.WEBKIT_PATH)
})().catch(err=>{console.error(err);process.exitCode=1})
