// Static renderer only. No private inputs are read at bundle time.
import {readFile, writeFile} from 'node:fs/promises'
import {build} from '../reader/node_modules/esbuild/lib/main.js'
const text=p=>readFile(p,'utf8')
const font=(await readFile('src/vendor/geist-latin.woff2')).toString('base64')
const style=(await text('src/atlas/style.css')).replace('FONTFILE','data:font/woff2;base64,'+font)
const script=(await build({entryPoints:['src/atlas/view.js'],target:'es2022',platform:'browser',format:'esm',
 minify:true,bundle:true,write:false,legalComments:'inline',charset:'utf8'})).outputFiles[0].text
const notices=await Promise.all(['LICENSE','Geist-OFL.txt'].map(n=>text('src/vendor/'+n)))
const page=(await text('src/atlas/view.html')).replace('/*STYLE*/',()=>style)
 .replace('/*APP*/',()=>script.replace(/<\/script/gi,'<\\/script'))
 .replace('<!--NOTICES-->',()=>'<script type="text/plain">'+notices.join('\n\n')+'</script>')
await writeFile('tools/atlas/view.html',page)
