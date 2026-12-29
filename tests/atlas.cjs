// Use only the bundled reference or the artificial rehearsal.
const {webkit,chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const assert=require('node:assert/strict')
const url=pathToFileURL(path.resolve(process.argv[2]||'Example Atlas.html')).href
async function test(engine,executablePath,mobile=false) {
 const browser=await engine.launch({executablePath,args:engine===chromium?['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']:[]})
 try{
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1450,height:875},reducedMotion:'reduce'})
  const errors=[],network=[]
  p.setDefaultTimeout(7500)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200))})
  p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,170))})
  await p.route(/^https?:/,r=>{network.push(r.request().method());return r.abort()})
  await p.goto(url)
  const waitImage=async()=>p.waitForFunction(()=>document.querySelector('#current img').naturalWidth===240)
  const capture=async name=>{
   if(process.env.ATLAS_SHOTS)await p.screenshot({path:process.env.ATLAS_SHOTS+'/'+engine.name()+(mobile?'-mobile':'')+'-'+name+'.png',fullPage:true})
  }
  await p.waitForSelector('body[data-ready=yes]')
  await p.waitForFunction(()=>document.querySelector('#axial').getContext('2d').getImageData(0,0,360,360).data.some((v,i)=>i%4===0&&v>50))
  const ruler=p.locator('#ruler')
  const box=await ruler.boundingBox(),tools=await p.locator('#tools').boundingBox()
  assert(box.x+box.width<=tools.x||box.x>=tools.x+tools.width)
  if(await p.evaluate(()=>!!JSON.parse(document.getElementById('case').textContent).reference)){
   await p.waitForTimeout(300)
   await p.waitForSelector('#landmark:visible')
   assert.equal(await p.locator('#landmark').innerText(),'Kidneys')
   await capture('reference')
   assert.equal(await p.locator('#regionList .entryButton').count(),10)
   await ruler.press('Home');assert.equal(await p.locator('#level').innerText(),'1 / 294')
   await ruler.press('End');assert.equal(await p.locator('#region').innerText(),'Feet')
   const rulerRect=await ruler.boundingBox(),x=rulerRect.x+rulerRect.width/2
   await p.mouse.move(x,rulerRect.y+rulerRect.height*.25);await p.mouse.down()
   await p.mouse.move(x,rulerRect.y+rulerRect.height*.73,{steps:9});await p.mouse.up()
   assert.equal(await p.locator('#region').innerText(),'Knees')
   await ruler.press('ArrowDown')
   await ruler.press('ArrowDown')
   await p.waitForSelector('#landmark[hidden]',{state:'attached'})
   await p.click('#pins button[aria-label="Abdomen"]')
   assert.equal(await p.locator('#region').innerText(),'Abdomen')
   await p.click('#chooser button:last-child')
   await p.click('#enlarge')
   await p.waitForFunction(()=>document.querySelector('.radiogram img').naturalWidth===256)
   assert.match(await p.locator('.radiogram img').getAttribute('alt'),/T2/)
   await p.click('#next')
   const i=+await p.inputValue('#scrub')
   await p.click('#compare')
   await p.waitForFunction(()=>[...document.querySelectorAll('.radiogram img')].every(el=>el.naturalWidth===256))
   assert(await p.evaluate(idx=>{
    const ref=JSON.parse(document.getElementById('case').textContent).overview[idx]
    const [a,b]=Array.from(document.querySelectorAll('.radiogram img'),el=>el.src.split(',')[1])
    return a!==b&&a===ref.image&&b===ref.image2
   },i))
   await capture('contrasts')
   await p.click('#back')
   assert.equal(await ruler.getAttribute('aria-valuenow'),String(i+1))
   await p.click('#closer');await p.click('#reset')
   for(const b of await p.locator('#modes button').all()){
    await b.click()
    assert.equal(await b.getAttribute('aria-pressed'),'true')
   }
   await p.click('#review');assert.match(await p.locator('#details').innerText(),/postmortem/)
   await p.click('#close')
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   assert.deepEqual(network,[]);assert.deepEqual(errors,[])
   console.log('PASS',engine.name(),mobile?'mobile viewport':'desktop','full-body sweep, 294 levels, T1 + T2, pins, layers, no requests')
   return
  }
  await capture('mapped')
  assert.equal(await p.locator('#level').innerText(),'S003 · Slice 25')
  await p.click('#enlarge')
  await waitImage()
  assert.equal(await p.inputValue('#current input'),'25')
  await p.click('#bodyTab')
  assert.equal(await ruler.getAttribute('aria-valuemax'),'48')
  await p.click('#chooser .dates button:first-child')
  assert.equal(await p.locator('#regionList .entryButton').count(),2)
  await p.click('#chooser .dates button:last-child')
  await p.locator('#regionList .entryButton').first().click()
  await waitImage()
  await p.waitForSelector('#surface:visible')
  assert.equal(await p.locator('#timeline button').count(),3)
  assert.equal(await p.locator('#topics button').count(),3)
  await p.waitForTimeout(300)
  await capture('home')
  await p.click('#rotate');await p.click('#rotate')
  if(await p.locator('#layers button').count()>1){
    await p.click('#layers button:last-child');await p.click('#layers button:last-child')
  }
  const jump=async k=>p.locator('#current input').evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'))},k)
  await jump(27)
  assert.equal(await p.locator('#current .tag').innerText(),'Image 27')
  await p.click('#current .jump')
  assert.equal(await p.inputValue('#current input'),'25')
  for(let i=0;i<3;i++){
    await p.locator('#evidence button').nth(i).click()
    await p.waitForFunction(y=>document.querySelector('#current img').alt.includes(y),String(2026-2*i))
    assert.equal(await p.inputValue('#current .series'),'S00'+(3-i))
    assert.equal(await p.inputValue('#current input'),'25')
    assert.equal(await p.locator('#current .tag').innerText(),'Report reference')
    const pair=await p.evaluate(()=>{
      const sample=JSON.parse(document.getElementById('case').textContent)
      const cur=document.querySelector('#current .series').value
      return document.querySelector('#current img').src.split(',')[1]===sample.series.find(s=>s.id===cur).images[24]
    })
    assert(pair)
  }
  await p.click('#timeline button:last-child')
  await p.click('#compare')
  await p.waitForSelector('#earlier:visible')
  assert.equal(await p.inputValue('#earlier .studyDate'),'2024-05-04')
  assert.equal(await p.inputValue('#current .studyDate'),'2026-05-04')
  await p.selectOption('#earlier .studyDate','2022-05-04')
  await p.waitForFunction(()=>document.querySelector('#earlier img').alt.includes('2022'))
  await capture('compare')
  await p.click('#earlier .next')
  assert.equal(await p.inputValue('#current input'),'25')
  assert.equal(await p.inputValue('#earlier input'),'26')
  await p.click('#topics button:nth-child(2)')
  assert.equal(await p.locator('#evidence button').count(),0)
  assert.equal(await p.locator('#current .tag.link').count(),0)
  await p.click('#review');await p.click('#close')
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(network,[]);assert.deepEqual(errors,[])
  console.log('PASS',engine.name(),mobile?'mobile viewport':'desktop','3D, three image links, compare dates, report-only topic, zero network')
 }finally{await browser.close()}
}
;(async()=>{
 await test(chromium,process.env.CHROMIUM_PATH)
 await test(webkit,process.env.WEBKIT_PATH)
 await test(chromium,process.env.CHROMIUM_PATH,true)
})().catch(err=>{console.error(err);process.exitCode=1})
