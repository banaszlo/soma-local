import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'

const out = '../../src/vendor/reader'
await build({
  stdin: {
    contents: `import dicom from 'dicom-parser'
export { dicom }
export { BlobReader, ZipReader } from '@zip.js/zip.js/lib/zip-core-native.js'`,
    resolveDir: process.cwd(),
  },
  format: 'esm', bundle: true, minify: true, platform: 'browser', target: 'es2022',
  outfile: out + '/deps.js',
})
await copyFile('node_modules/dicom-parser/LICENSE', out + '/dicom-parser.LICENSE.txt')
await copyFile('node_modules/@zip.js/zip.js/LICENSE', out + '/zip.js.LICENSE.txt')
