// The PDF reader with its worker, for the browser (Step 291). Read in when the first PDF is added.

import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { readPdf, setWorker } from './pdf'

if (globalThis.document) setWorker(new URL(workerUrl, document.baseURI).href) // (the tests have no page)
export const openPdf = (bytes, onPage) => readPdf(bytes, onPage)
