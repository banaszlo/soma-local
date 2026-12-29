import {readStudies} from './lib/reader.js'
self.onmessage = async ({data}) => {
  try {
    const result = await readStudies(data, ({done,total}) => self.postMessage({done,total}))
    const buffers = new Set()
    for (const study of result.studies) for (const series of study.series) {
      for (const frame of series.frames) buffers.add(frame.pixels.buffer)
    }
    self.postMessage({result}, [...buffers])
  } catch {
    self.postMessage({error:true})
  }
}
