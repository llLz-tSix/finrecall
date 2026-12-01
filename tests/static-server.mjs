import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const dist = path.resolve('dist')
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }
createServer(async (request, response) => {
  const local = '/finrecall/'
  try {
    const url = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname)
    if (!url.startsWith(local)) throw new Error('Outside app directory')
    const file = path.resolve(dist, url.slice(local.length) || 'index.html')
    if (!file.startsWith(dist + path.sep)) throw new Error('Outside dist')
    const content = await readFile(file)
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream' })
    response.end(content)
  } catch {
    response.writeHead(404)
    response.end('Not found')
  }
}).listen(4176, '127.0.0.1')
