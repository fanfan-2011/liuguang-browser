import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { unzipSync } from 'fflate'

const MAX_COMPRESSED_BYTES = 100 * 1024 * 1024
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024
const MAX_FILES = 5000
const MAX_PATH = 1024

export function readCrxPayload(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer.toString('ascii', 0, 4) !== 'Cr24') {
    throw new Error('不是有效的 CRX 文件')
  }
  if (buffer.length < 12) throw new Error('CRX 文件头不完整')
  const version = buffer.readUInt32LE(4)
  let offset = 0
  if (version === 2) {
    if (buffer.length < 16) throw new Error('CRX 文件头不完整')
    const publicKeyLength = buffer.readUInt32LE(8)
    const signatureLength = buffer.readUInt32LE(12)
    offset = 16 + publicKeyLength + signatureLength
  } else if (version === 3) {
    if (buffer.length < 12) throw new Error('CRX 文件头不完整')
    const headerLength = buffer.readUInt32LE(8)
    offset = 12 + headerLength
  } else {
    throw new Error('不支持此 CRX 版本')
  }
  if (offset <= 0 || offset >= buffer.length) throw new Error('CRX 文件头无效')
  return buffer.subarray(offset)
}

function normalizeZipEntry(raw: string): string | null {
  const value = raw.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!value || value.endsWith('/')) return null
  if (value.length > MAX_PATH) throw new Error('压缩包内路径过长')
  if (/^[A-Za-z]:/.test(value)) throw new Error('压缩包包含绝对路径')
  const parts = value.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\u0000'))) {
    throw new Error('压缩包包含不安全的路径')
  }
  return parts.join('/')
}

export function extractZipToStaging(buffer: Buffer, stagingDir: string): void {
  if (buffer.length > MAX_COMPRESSED_BYTES) throw new Error('压缩包超过 100MB 限制')
  let total = 0
  let count = 0
  const files = unzipSync(buffer, {
    filter: (file) => {
      count += 1
      if (count > MAX_FILES) throw new Error('压缩包内文件过多')
      if (file.name.endsWith('/')) return false
      normalizeZipEntry(file.name)
      total += file.originalSize
      if (total > MAX_UNCOMPRESSED_BYTES) throw new Error('解压后体积超过 200MB 限制')
      if (file.compression !== 0 && file.compression !== 8) throw new Error('压缩包使用了不支持的压缩格式')
      return true
    }
  })
  mkdirSync(stagingDir, { recursive: true })
  const root = resolve(stagingDir)
  for (const [rawName, bytes] of Object.entries(files)) {
    const name = normalizeZipEntry(rawName)
    if (!name) continue
    const target = resolve(root, name)
    if (target !== root && !target.startsWith(root + sep)) throw new Error('压缩包包含越界路径')
    mkdirSync(resolve(target, '..'), { recursive: true })
    writeFileSync(target, bytes)
  }
}

export interface CopyLimits {
  totalBytes: number
  files: number
}

export function copyFolderToStaging(source: string, stagingDir: string): CopyLimits {
  const sourceRoot = resolve(source)
  let totalBytes = 0
  let files = 0
  const copy = (from: string, relative: string): void => {
    const entries = readdirSync(from, { withFileTypes: true })
    for (const entry of entries) {
      const rel = relative ? relative + '/' + entry.name : entry.name
      if (rel.length > MAX_PATH) throw new Error('扩展目录内路径过长')
      const full = join(from, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        copy(full, rel)
        continue
      }
      if (!entry.isFile()) continue
      files += 1
      if (files > MAX_FILES) throw new Error('扩展目录内文件过多')
      const size = statSync(full).size
      totalBytes += size
      if (totalBytes > MAX_UNCOMPRESSED_BYTES) throw new Error('扩展目录超过 200MB 限制')
      const target = resolve(stagingDir, rel)
      if (!target.startsWith(resolve(stagingDir) + sep)) throw new Error('扩展目录包含越界路径')
      mkdirSync(resolve(target, '..'), { recursive: true })
      copyFileSync(full, target)
    }
  }
  if (!existsSync(sourceRoot) || !statSync(sourceRoot).isDirectory()) throw new Error('选择的扩展文件夹不存在')
  mkdirSync(stagingDir, { recursive: true })
  copy(sourceRoot, '')
  return { totalBytes, files }
}

export function findManifestRoot(stagingDir: string): string {
  if (existsSync(join(stagingDir, 'manifest.json'))) return stagingDir
  let entries: string[] = []
  try {
    entries = readdirSync(stagingDir).filter((name) => {
      try {
        return statSync(join(stagingDir, name)).isDirectory()
      } catch {
        return false
      }
    })
  } catch {
    throw new Error('无法读取扩展目录')
  }
  if (entries.length === 1) {
    const candidate = join(stagingDir, entries[0])
    if (existsSync(join(candidate, 'manifest.json'))) return candidate
  }
  throw new Error('压缩包根目录缺少 manifest.json')
}

export function readArchiveBuffer(file: string): Buffer {
  const info = statSync(file)
  if (!info.isFile()) throw new Error('选择的文件无效')
  if (info.size > MAX_COMPRESSED_BYTES) throw new Error('压缩包超过 100MB 限制')
  return readFileSync(file)
}

export function isDirectoryPath(path: string): boolean {
  try {
    const info = lstatSync(path)
    return info.isDirectory() && !info.isSymbolicLink()
  } catch {
    return false
  }
}
