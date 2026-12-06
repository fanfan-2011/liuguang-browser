import { _electron } from '@playwright/test'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = path.join(root, '.p0')
await fs.mkdir(dir, { recursive: true })

const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
for (let i = 0; i < 2; i++) {
  const page = pdf.addPage([595, 842])
  page.drawText('Hello PDF ' + (i + 1), { x: 60, y: 760, size: 24, font, color: rgb(0, 0, 0) })
  page.drawText('This is a P0 worker test.', { x: 60, y: 720, size: 14, font })
}
const bytes = await pdf.save()
await fs.writeFile(path.join(dir, 'sample.pdf'), bytes)
const b64 = Buffer.from(bytes).toString('base64')
const pdfjsUrl = pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/build/pdf.mjs')).href
const workerUrl = pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/build/pdf.worker.mjs')).href

const html = '<!doctype html><meta charset="utf-8"><body><canvas id="c"></canvas><script type="module">' +
  'import * as pdfjs from ' + JSON.stringify(pdfjsUrl) + ';' +
  'pdfjs.GlobalWorkerOptions.workerSrc = ' + JSON.stringify(workerUrl) + ';' +
  'window.runTest = async (b64) => {' +
  '  const raw = atob(b64); const data = new Uint8Array(raw.length); for (let i=0;i<raw.length;i++) data[i]=raw.charCodeAt(i);' +
  '  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;' +
  '  const page = await doc.getPage(1); const viewport = page.getViewport({ scale: 1.5 });' +
  '  const canvas = document.getElementById("c"); canvas.width = viewport.width; canvas.height = viewport.height;' +
  '  const ctx = canvas.getContext("2d"); await page.render({ canvasContext: ctx, viewport }).promise;' +
  '  const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data; let nonWhite = 0;' +
  '  for (let i=0;i<pixels.length;i+=4) if (pixels[i] < 250 || pixels[i+1] < 250 || pixels[i+2] < 250) nonWhite++;' +
  '  return { pages: doc.numPages, width: canvas.width, height: canvas.height, nonWhite, worker: pdfjs.GlobalWorkerOptions.workerSrc };' +
  '};' +
  '</script></body>'
await fs.writeFile(path.join(dir, 'index.html'), html)
const main = 'const { app, BrowserWindow } = require("electron");\n' +
  'app.whenReady().then(() => { const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } }); w.loadFile(' + JSON.stringify(path.join(dir, 'index.html')) + '); });\n' +
  'app.on("window-all-closed", () => app.quit());\n'
await fs.writeFile(path.join(dir, 'main.cjs'), main)

const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const electronApp = await _electron.launch({ executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'), args: [path.join(dir, 'main.cjs')], cwd: root, env })
const page = await electronApp.firstWindow()
await page.waitForLoadState('domcontentloaded')
const result = await page.evaluate((b64) => window.runTest(b64), b64)
console.log('PDF_WORKER_RESULT', JSON.stringify(result))
await electronApp.close()