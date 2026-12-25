// 在本机模拟 GitHub Pages：把一个目录放在 /jizhang/ 下。只用于测试。
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}

export function serveSite(directory, port) {
  const server = createServer(async (request, response) => {
    let path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname))
    if (path.endsWith('/')) path += 'index.html'
    try {
      if (!path.startsWith('/jizhang/')) throw new Error('not found')
      const body = await readFile(join(directory, path.slice('/jizhang/'.length)))
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
      response.end(body)
    } catch {
      response.writeHead(404).end('404')
    }
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await serveSite('site', 4173)
