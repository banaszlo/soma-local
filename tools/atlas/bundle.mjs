// Static renderer only. No private inputs are read at bundle time.
import {readFile, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {build} from '../reader/node_modules/esbuild/lib/main.js'
const text=p=>readFile(p,'utf8')
const font=(await readFile('src/vendor/geist-latin.woff2')).toString('base64')
const model=(await readFile('src/mannequin.bin')).toString('base64')
const style=(await text('src/atlas/style.css')+'\n'+await text('src/atlas/body.css')).replace('FONTFILE','data:font/woff2;base64,'+font)
const script=(await build({entryPoints:['src/atlas/view.js'],target:'es2022',platform:'browser',format:'esm',
 minify:true,bundle:true,write:false,legalComments:'inline',charset:'utf8'})).outputFiles[0].text
const notices=await Promise.all(['LICENSE','Geist-OFL.txt'].map(n=>text('src/vendor/'+n)))
const page=(await text('src/atlas/view.html')).replace('/*STYLE*/',()=>style)
 .replace('/*BODY*/',()=>model)
 .replace('/*APP*/',()=>script.replace(/<\/script/gi,'<\\/script'))
 .replace('<!--NOTICES-->',()=>'<script type="text/plain">'+notices.join('\n\n')+'</script>')
// Reuse only the reviewed NLM tour. Never build this example from a user's atlas.
const reference='Example Atlas.html'
const payload=(await text(reference)).split('id="case">')[1]?.split('</script>')[0]
if(!payload||createHash('sha256').update(payload).digest('hex')!=='69db225bffb66459e4ddccdffc9db29efea197862f398aeae1dcdce04a7e071d'){
 throw Error('Restore the reviewed Visible Human example from the original download.')
}
await writeFile('tools/atlas/view.html',page)
await writeFile(reference,page.replace('__SOMA_DATA__',()=>payload))
