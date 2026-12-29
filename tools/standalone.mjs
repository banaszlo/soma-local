// Bundle a static, double-clickable file from the same reviewed build as the launcher.
import {readFile,writeFile} from 'node:fs/promises'
const text=name=>readFile('dist/'+name,'utf8')
const base64=async name=>(await readFile('dist/'+name)).toString('base64')
const body=async name=>(await text(name+'.html')).split('<body>')[1].split('</body>')[0]
const styles=async name=>{
 let css=await text(name+'.css')
 for(const font of ['geist-latin.woff2','geist-mono-latin.woff2']){
  css=css.replace('vendor/'+font,'data:font/woff2;base64,'+await base64('vendor/'+font))
 }
 return css
}
const code=async name=>(await text(name+'.js')).replace(/<\/script/gi,'<\\/script')
const notices=await Promise.all(['LICENSE','Geist-OFL.txt','reader/zip.js.LICENSE.txt','reader/dicom-parser.LICENSE.txt'].map(n=>text('vendor/'+n)))
const page=`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; worker-src blob:; base-uri 'none'; form-action 'none'">
<link rel="icon" href="data:,">
<title>Soma · Offline MRI viewer</title>
</head><body>
<noscript>Open Soma.html in a web browser with JavaScript enabled.</noscript>
<template id="demoPage"><style>${await styles('style')}</style>${(await body('index')).replace('href="viewer.html"','href="#viewer"')}</template>
<template id="viewerPage"><style>${await styles('viewer')}</style>${(await body('viewer')).replaceAll('href="./"','href="#demo"')}</template>
<script type="application/octet-stream" id="payload-mannequin.bin">${await base64('mannequin.bin')}</script>
<script type="application/octet-stream" id="payload-example.zip">${await base64('example.zip')}</script>
<script type="text/plain" id="third-party-licenses">${notices.join('\n\n')}</script>
<script type="module">
const viewer=location.hash==='#viewer'||location.hash==='#sample'
const contents=document.getElementById(viewer?'viewerPage':'demoPage').content.cloneNode(true)
document.querySelectorAll('template').forEach(t=>t.remove())
document.body.append(contents)
window.addEventListener('hashchange',()=>location.reload())
if(viewer){
 await (async()=>{${await code('viewer')}
 })()
}else{
 await (async()=>{${await code('app')}
 })()
}
</script>
</body></html>`
await writeFile('Soma.html',page)
