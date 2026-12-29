// Photograph repeatable angles and levels on the downloaded reference, without private cases.
const { chromium, webkit } = require('playwright-core')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const dir = process.env.POSE_OUTPUT || 'tests/output/pose/latest'
async function check(phone) {
 const engine = phone && process.env.POSE_WEBKIT ? webkit : chromium
 const browser = await engine.launch(engine===webkit ? {executablePath:process.env.WEBKIT_PATH} :
    {executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']})
 try {
  const page = await browser.newPage({viewport:phone?{width:390,height:844}:{width:1480,height:960},
    hasTouch:phone,isMobile:phone,deviceScaleFactor:phone?2:1.5,reducedMotion:'reduce'})
  page.setDefaultTimeout(12500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:/,r=>{errors.push(r.request().method());return r.abort()})
  await page.goto(pathToFileURL(path.resolve(process.argv[2]||'Example Atlas.html')).href)
  await page.waitForSelector('body[data-ready=yes]')
  await page.waitForFunction(()=>document.querySelector('#organList img')?.naturalWidth>0)
  const figure=page.locator('#figure'),box=await figure.boundingBox()
  let yaw=.23
  const shot=async(name,full=false)=>{
    await page.waitForTimeout(140)
    const clip=phone||full?undefined:{x:Math.floor(box.x+box.width/2-178),y:Math.floor(box.y),width:362,height:Math.floor(box.height)}
    await page.screenshot({path:dir+'/'+(phone?'phone-':'desktop-')+name+'.png',clip,scale:full?'css':'device'})
  }
  async function rotate(to){
    let delta=Math.round((to-yaw)/.009)
    while(Math.abs(delta)>0){
      const step=Math.sign(delta)*Math.min(210,Math.abs(delta))
      const x=Math.round(box.x+box.width*.5-step/2),y=box.y+box.height*.51
      await page.mouse.move(x,y);await page.mouse.down()
      await page.mouse.move(x+step,y,{steps:2});await page.mouse.up()
      yaw+=step*.009;delta-=step
    }
  }
  const jump=async n=>{
    await page.locator('#scrub').evaluate((el,n)=>{el.value=n-1;el.dispatchEvent(new Event('input'))},n)
    await page.waitForFunction(n=>document.querySelector('#level').innerText===n+' / 294',n)
  }
  await shot('home',true)
  await rotate(Math.PI/2);await shot('side')
  await rotate(.72);await jump(85);await shot('chest')
  await rotate(-1.38);await jump(155);await shot('hip')
  assert(await page.locator('#partial').isVisible())
  await rotate(-Math.PI);await jump(215);await shot('rear')
  assert(await page.locator('#partial').isHidden())
  await rotate(-.14);await jump(14);await shot('head')
  assert(await page.locator('#partial').isVisible())
  const ruler=page.locator('#ruler'),rect=await ruler.boundingBox()
  await page.mouse.move(rect.x+rect.width/2,rect.y+1);await page.mouse.down()
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height-1,{steps:17});await page.mouse.up()
  assert.equal(await page.locator('#region').innerText(),'Feet')
  await shot('feet')
  assert.deepEqual(errors,[])
  console.log('PASS',engine.name(),phone?'phone':'desktop','angles and sweep')
 } finally {await browser.close()}
}
;(async()=>{await check(false);await check(true)})().catch(err=>{console.error(err);process.exitCode=1})
