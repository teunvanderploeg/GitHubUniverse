import { processCity, type Job } from './process'
self.onmessage = (event: MessageEvent<Job>) => {
  try {
    self.postMessage(processCity(event.data))
  } catch {
    self.postMessage(null)
  }
}
