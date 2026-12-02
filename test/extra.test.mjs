import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const home = mkdtempSync(join(tmpdir(), 'proof-board-extra-home-'))
process.env.DSH_HOME = home

const { itemOf, readCachedThumb, saveNote, scan, toRel, writeCachedThumb } = await import('../lib/board.js')
const { readSkills } = await import('../lib/skills.js')
const { thumbFor } = await import('../lib/thumbs.js')
const { createTools } = await import('../lib/tools.js')
const { apply } = await import('../lib/index.js')

test('skills.js 支持 BOM 和 CRLF 的 SKILL.md', () => {
  const dir = mkdtempSync(join(tmpdir(), 'proof-board-skills-'))
  const skillDir = join(dir, 'demo')
  mkdirSync(skillDir, { recursive: true })
  writeFileSync(
    join(skillDir, 'SKILL.md'),
    '\uFEFF---\r\nname: demo-skill\r\ndescription: "CRLF test"\r\n---\r\n# Body\r\n',
  )
  const list = readSkills(dir)
  assert.equal(list.length, 1)
  assert.equal(list[0].name, 'demo-skill')
  assert.equal(list[0].description, 'CRLF test')
  rmSync(dir, { recursive: true, force: true })
})

test('itemOf 与 toRel 拒绝逃出工作区的符号链接', () => {
  const outside = mkdtempSync(join(tmpdir(), 'proof-board-out-'))
  const ws = mkdtempSync(join(tmpdir(), 'proof-board-ws-'))
  const secret = join(outside, 'secret.html')
  writeFileSync(secret, '<h1>secret</h1>')
  symlinkSync(secret, join(ws, 'leak.html'))

  assert.throws(() => itemOf(ws, 'leak.html'), /不在工作区/)
  assert.throws(() => toRel(ws, 'leak.html'), /不在工作区/)
  assert.throws(() => itemOf(ws, 'sub\\a.html'), /不在工作区/)

  rmSync(outside, { recursive: true, force: true })
  rmSync(ws, { recursive: true, force: true })
})

test('scan limit=0 返回空数组且 writeCachedThumb 可读回', () => {
  const ws = mkdtempSync(join(tmpdir(), 'proof-board-ws-'))
  writeFileSync(join(ws, 'deck.pptx'), 'dummy')
  const zero = scan(ws, { limit: 0 })
  assert.equal(zero.total, 1)
  assert.equal(zero.items.length, 0)

  const item = itemOf(ws, 'deck.pptx')
  writeCachedThumb(ws, item, Buffer.from('PNGDATA'), { width: 100, height: 80 })
  assert.equal(readCachedThumb(ws, item).toString(), 'PNGDATA')
  rmSync(ws, { recursive: true, force: true })
})

test('thumbFor 在读取前拦截超限文件并去重并发渲染', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'proof-board-thumb-'))
  writeFileSync(join(ws, 'big.pptx'), 'x'.repeat(100))
  const item = itemOf(ws, 'big.pptx')

  let calls = 0
  const ctx = {
    get(name) {
      if (name !== 'officeKit') return null
      return {
        async renderImages(req) {
          calls += 1
          await req.source.read(null, 10)
          return { images: [{ png: Buffer.from('ok'), width: 10, height: 10 }] }
        },
      }
    },
  }
  const res = await thumbFor(ctx, ws, item)
  assert.equal(res, null)
  assert.equal(calls, 1)
  rmSync(ws, { recursive: true, force: true })
})

test('tools 参数校验和 proof_board_scan / note / handoff 流程', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'proof-board-tools-'))
  writeFileSync(join(ws, 'clip.mp4'), 'video')
  const tools = createTools({ rootOf: () => ws, boardUrl: () => 'http://127.0.0.1/proof-board/', workspaceId: () => 'ws1' })
  const scanTool = tools.find((t) => t.name === 'proof_board_scan')
  const noteTool = tools.find((t) => t.name === 'proof_board_note')
  const handoffTool = tools.find((t) => t.name === 'proof_board_handoff')

  await assert.rejects(() => scanTool.execute({ unknown: 1 }), /未知参数/)
  await noteTool.execute({ path: 'clip.mp4', verdict: 'fix', text: '剪掉片头' })
  const scanned = await scanTool.execute({ kinds: ['video'], withNotes: 'open' })
  assert.equal(scanned.items.length, 1)
  assert.equal(scanned.items[0].verdict, 'fix')
  const handed = await handoffTool.execute({})
  assert.equal(handed.items, 1)
  assert.equal(handed.open, 1)
  rmSync(ws, { recursive: true, force: true })
})

test('HTTP 路由：CSP 隔离、Range 206、413 超大 JSON、未知 ws 不串库', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'proof-board-http-'))
  writeFileSync(join(ws, 'page.html'), '<script>alert(1)</script>')
  writeFileSync(join(ws, 'video.mp4'), '0123456789')
  saveNote(ws, 'page.html', { verdict: 'fix', text: 'check' })

  let routeHandler = null
  const ctx = {
    get(name) {
      if (name === 'workspaceRegistry') return { list: () => [{ id: 'w1', title: 'WS1', path: ws }] }
      return null
    },
    effect(fn) { fn() },
    skills: { registerProvider() {} },
    tools: { register() {} },
    webServer: {
      getOrigin: () => 'http://127.0.0.1:3000',
      register(cfg) { routeHandler = cfg.handler },
    },
  }
  apply(ctx, {})

  const invoke = (method, url, headers = {}, chunks = []) =>
    new Promise((resolve) => {
      const req = new EventEmitter()
      req.method = method
      req.url = url
      req.headers = headers
      req.destroy = () => {}
      let status = 0
      let resHeaders = {}
      const body = []
      const res = {
        headersSent: false,
        writeHead(code, h = {}) {
          status = code
          resHeaders = h
          this.headersSent = true
        },
        write(buf) { body.push(Buffer.from(buf)) },
        end(buf) {
          if (buf) body.push(Buffer.from(buf))
          resolve({ status, headers: resHeaders, body: Buffer.concat(body).toString('utf8') })
        },
        on() {},
        once() {},
        emit() {},
        destroy() {},
      }
      const done = routeHandler(req, res)
      queueMicrotask(() => {
        for (const chunk of chunks) req.emit('data', Buffer.from(chunk))
        req.emit('end')
      })
      void done
    })

  // /api/board 返回 notedItems，即使按 video 筛选
  const board = await invoke('GET', '/proof-board/api/board?ws=w1&kinds=video')
  assert.equal(board.status, 200)
  const boardJson = JSON.parse(board.body)
  assert.equal(boardJson.items.length, 1)
  assert.equal(boardJson.notedItems.length, 1)

  // /api/board 传入不存在的 ws 不回退到 w1
  const badWs = await invoke('GET', '/proof-board/api/board?ws=missing')
  assert.equal(badWs.status, 400)

  // /ws/ HTML 带 sandbox CSP，且禁止 backslash
  const html = await invoke('GET', '/proof-board/ws/w1/page.html')
  assert.equal(html.status, 200)
  assert.match(html.headers['content-security-policy'], /sandbox/)
  const slash = await invoke('GET', '/proof-board/ws/w1/sub%5Cpage.html')
  assert.equal(slash.status, 404)

  // Range 206 支持
  const rangeRes = await invoke('GET', '/proof-board/ws/w1/video.mp4', { range: 'bytes=2-5' })
  assert.equal(rangeRes.status, 206)
  assert.equal(rangeRes.headers['content-range'], 'bytes 2-5/10')
  assert.equal(rangeRes.body, '2345')

  // 超大 JSON 返回 413 而不是卡死
  const big = await invoke(
    'POST',
    '/proof-board/api/note',
    { 'content-type': 'application/json', host: '127.0.0.1:3000' },
    ['x'.repeat(300 * 1024)],
  )
  assert.equal(big.status, 413)

  rmSync(ws, { recursive: true, force: true })
  rmSync(home, { recursive: true, force: true })
})
