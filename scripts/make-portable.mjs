import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const { path7za } = require('7zip-bin')
const run = promisify(execFile)

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const version = pkg.version
const unpacked = join(root, 'release', 'win-unpacked')
const exe = join(unpacked, '流光浏览器.exe')
try {
  await stat(exe)
} catch {
  console.error('未找到 release/win-unpacked，请先运行 npm run dist:installer。')
  process.exit(1)
}

const folderName = `流光浏览器-${version}-便携版`
const stageRoot = join(root, 'release', 'portable-stage')
const stage = join(stageRoot, folderName)
await rm(stageRoot, { recursive: true, force: true })
await mkdir(stageRoot, { recursive: true })
console.log('复制程序文件...')
await cp(unpacked, stage, { recursive: true })
await writeFile(join(stage, '.portable'), '')
await writeFile(
  join(stage, '便携版使用说明.txt'),
  [
    '流光浏览器 便携版',
    '',
    '1. 将整个文件夹解压到任意位置（不要只复制 exe）。',
    '2. 双击“流光浏览器.exe”即可运行，无需安装。',
    '3. 书签、历史、密码等数据保存在本目录的 Data 文件夹中，可随文件夹一起迁移。',
    '4. 便携版密码库使用主密码加密，首次保存密码时请设置并牢记主密码（忘记无法找回）。',
    '5. 请勿删除 .portable 文件，它用于让程序把数据写入本目录；目录必须可写。',
    '6. 卸载时直接删除整个文件夹即可，不会在系统中残留数据。',
    ''
  ].join('\r\n'),
  'utf8'
)

const zipPath = join(root, 'release', `${folderName}.zip`)
await rm(zipPath, { force: true })
console.log('压缩便携版...')
const { stdout } = await run(path7za, ['a', '-tzip', '-mx=5', '-mmt=on', zipPath, folderName], {
  cwd: stageRoot,
  maxBuffer: 32 * 1024 * 1024
})
if (stdout.trim()) console.log(stdout.trim().split('\n').slice(-6).join('\n'))
await rm(stageRoot, { recursive: true, force: true })
const info = await stat(zipPath)
console.log(`便携版已生成: ${zipPath}`)
console.log(`大小: ${(info.size / 1024 / 1024).toFixed(1)} MB`)
