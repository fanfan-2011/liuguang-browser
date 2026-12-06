import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import {
  extractZipToStaging,
  findManifestRoot,
  readArchiveBuffer,
  readCrxPayload
} from '../../src/main/extensions/archive'

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'liuguang-archive-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function crxV2(payload: Buffer, publicKey = Buffer.from('key'), signature = Buffer.from('sig')): Buffer {
  const header = Buffer.alloc(16)
  header.write('Cr24', 0, 'ascii')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(publicKey.length, 8)
  header.writeUInt32LE(signature.length, 12)
  return Buffer.concat([header, publicKey, signature, payload])
}

function crxV3(payload: Buffer, headerJson = Buffer.from('{"crx_version":3}')): Buffer {
  const header = Buffer.alloc(12)
  header.write('Cr24', 0, 'ascii')
  header.writeUInt32LE(3, 4)
  header.writeUInt32LE(headerJson.length, 8)
  return Buffer.concat([header, headerJson, payload])
}

describe('readCrxPayload', () => {
  it('解析 CRX2 与 CRX3 头并返回 zip 载荷', () => {
    const payload = Buffer.from('PK payload')
    expect(readCrxPayload(crxV2(payload)).toString()).toBe('PK payload')
    expect(readCrxPayload(crxV3(payload)).toString()).toBe('PK payload')
  })

  it('拒绝非 CRX、未知版本与损坏头', () => {
    expect(() => readCrxPayload(Buffer.from('not a crx'))).toThrow('不是有效的 CRX 文件')
    const unknown = Buffer.alloc(12)
    unknown.write('Cr24', 0, 'ascii')
    unknown.writeUInt32LE(9, 4)
    expect(() => readCrxPayload(unknown)).toThrow('不支持此 CRX 版本')
    const truncated = crxV2(Buffer.from('x'))
    expect(() => readCrxPayload(truncated.subarray(0, 10))).toThrow('CRX 文件头不完整')
    const badOffset = Buffer.alloc(16)
    badOffset.write('Cr24', 0, 'ascii')
    badOffset.writeUInt32LE(2, 4)
    badOffset.writeUInt32LE(0, 8)
    badOffset.writeUInt32LE(0, 12)
    expect(() => readCrxPayload(badOffset)).toThrow('CRX 文件头无效')
  })
})

describe('extractZipToStaging', () => {
  it('解压安全 zip 并找到单层包装目录中的 manifest', async () => {
    const staging = join(dir, 'stage')
    const buffer = Buffer.from(zipSync({
      'wrapped/manifest.json': new TextEncoder().encode('{"manifest_version":3,"name":"Zip","version":"1"}'),
      'wrapped/popup.html': new TextEncoder().encode('<html></html>')
    }))
    extractZipToStaging(buffer, staging)
    const root = findManifestRoot(staging)
    expect(root).toBe(join(staging, 'wrapped'))
    expect(JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8')).name).toBe('Zip')
  })

  it('支持 manifest.json 位于 zip 根目录', async () => {
    const staging = join(dir, 'root-stage')
    extractZipToStaging(Buffer.from(zipSync({ 'manifest.json': new TextEncoder().encode('{}') })), staging)
    expect(findManifestRoot(staging)).toBe(staging)
  })

  it('拒绝路径穿越与绝对盘符', async () => {
    const traversal = Buffer.from(zipSync({ '../evil.txt': new TextEncoder().encode('evil') }))
    expect(() => extractZipToStaging(traversal, join(dir, 'bad-traversal'))).toThrow('不安全的路径')

    const drive = Buffer.from(zipSync({ 'C:/Windows/evil.txt': new TextEncoder().encode('evil') }))
    expect(() => extractZipToStaging(drive, join(dir, 'bad-drive'))).toThrow('绝对路径')
  })

  it('拒绝缺少 manifest 的包装目录', async () => {
    const staging = join(dir, 'no-manifest')
    extractZipToStaging(Buffer.from(zipSync({ 'wrapped/readme.txt': new TextEncoder().encode('hi') })), staging)
    expect(() => findManifestRoot(staging)).toThrow('缺少 manifest.json')
  })
})

describe('readArchiveBuffer', () => {
  it('读取文件并拒绝目录', async () => {
    const file = join(dir, 'extension.zip')
    await writeFile(file, Buffer.from('zip'))
    expect(readArchiveBuffer(file).toString()).toBe('zip')
    expect(() => readArchiveBuffer(dir)).toThrow('选择的文件无效')
  })
})
