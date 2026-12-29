// The manual reader uses a fictional test archive. The atlas build verifies its own NLM tour.
import {build} from './tools/reader/node_modules/esbuild/lib/main.js'
import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const run=async (entry,define={})=>(await build({
  entryPoints:['src/'+entry+'.js'],format:'esm',target:'es2022',platform:'browser',define,
  write:false,bundle:true,minify:true,legalComments:'inline',charset:'utf8'
})).outputFiles[0].text
const sample=await readFile('dist/example.zip')
if(createHash('sha256').update(await readFile('src/mannequin.bin')).digest('hex')!=='0f7f63a8c6bb274522ab2c83cc25990e8a460cc74d5a837168be828574707ae0')throw Error('Check the synthetic mannequin before release')
if(createHash('sha256').update(sample).digest('hex')!=='053cbc4ac611a056d2932322c802342213363a037da798a832bab29e8bee34d0')throw Error('Generate and verify the fictional sample before building')
const worker=await run('worker')
const viewer=await run('viewer',{WORKER_SOURCE:JSON.stringify(worker)})
const demo=await run('app')
const to='dist/'
await mkdir(to+'vendor/reader',{recursive:true})
const assets=['index.html','viewer.html','viewer.css','style.css','mannequin.bin','vendor/geist-latin.woff2','vendor/geist-mono-latin.woff2','vendor/LICENSE','vendor/Geist-OFL.txt','vendor/reader/dicom-parser.LICENSE.txt','vendor/reader/zip.js.LICENSE.txt']
for(const path of assets){
 await copyFile('src/'+path,to+path)
}
await writeFile(to+'app.js',demo)
await writeFile(to+'viewer.js',viewer)
const checksums={}
for(const path of [...assets,'app.js','viewer.js','example.zip']){
 checksums[path]=createHash('sha256').update(await readFile(to+path)).digest('hex')
}
await writeFile(to+'checksums.json',JSON.stringify(checksums,null,2)+'\n')
await import('./tools/standalone.mjs')
await import('./tools/atlas/bundle.mjs')
console.log('Built Soma.html and the local viewer in dist/')
