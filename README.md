# 流光浏览器（Liuguang Browser）

一个面向 Windows 的轻量桌面浏览器。界面简洁，默认中文，基于 Electron 与 Chromium，内置运行环境，安装即用。

![新标签页](docs/screenshots/newtab.png)

## 功能

- 地址栏：网址/搜索智能识别，支持必应、百度、Google、DuckDuckGo 与自定义搜索
- 导航：后退、前进、刷新/停止、主页，支持鼠标侧键之外的常用快捷键
- 标签页：多标签、拖拽排序、中键关闭、右键菜单、关闭其他、恢复关闭的标签页
- 触屏布局：检测到触摸屏后自动放大标签栏、工具栏与按钮命中区，悬停操作常显，菜单可滚动，鼠标操作保持不变
- 触屏手势：标签长按菜单与拖动排序；PDF 双指缩放、单指平移与惯性滚动；网页双指缩放（页面缩放，与工具栏缩放共用）；内部页、弹层、收藏夹栏与密码/翻译浮层均适配触摸
- 站点信息：地址栏左侧安全状态、来源、Cookie 数量、站点权限、清除站点数据
- 收藏夹：星标收藏、收藏夹栏、文件夹、搜索、导入/导出 Netscape HTML
- 历史记录：按时间分组、搜索、删除、按时间范围清除
- 下载器：进度、暂停/继续/取消、打开文件/所在文件夹、失败状态、历史记录，工具栏提供独立下载小弹窗
- 网页翻译：基于必应翻译，外文页面自动提示，支持整页翻译、划词翻译与右键翻译，目标语言可设置
- 密码管理器：登录表单抓取、自动填充、多账号选择、查看/复制/删除；自动填充会等待登录表单渲染完成，刷新页面后会重新填充，填充后提交不再重复提示保存；安装版使用系统 DPAPI，便携版使用主密码加密库
- 登录记录迁移（仅便携版）：把 Cookie（包括 HttpOnly、会话与第三方 Cookie）用 AES-256-GCM 加密保存在 `Data`，复制整个 `Data` 到新电脑后自动恢复登录；设置页可关闭功能、查看站点并逐个删除，删除记录不会让当前浏览器退出登录
- 弹窗交互：菜单、下载、站点信息与确认弹窗支持点击外部或 Escape 关闭
- 权限管理：摄像头/麦克风、定位、通知等请求先询问，可记住选择
- 页面工具：查找栏、缩放、打印、开发者工具、全屏、网页右键菜单（返回、前进、刷新、另存为、QR、翻译）
- PDF 阅读器：内置 PDF.js 预览，绘图/荧光笔/橡皮擦/文字批注、搜索、缩放、旋转、打印、整篇文档翻译、保存与另存为、文档属性、隐藏批注、全屏
- PDF 打印：Chrome 风格配置页，可选择打印机、份数、纵横布局、全部/奇偶/自定义页码范围、颜色、单双面；展开更多设置可调纸张大小、缩放与每张纸页数，并可切换 Windows 系统打印对话框
- QR 代码：工具栏菜单与网页右键均可为当前页面/链接生成二维码，支持复制链接与保存 PNG
- 通行密钥：接管 Chromium WebAuthn 账号选择，通过 Windows Hello 完成 Passkey 登录
- 设置：独立设置页、浅色/深色/跟随系统、5 种强调色、启动行为、下载目录、隐私清理
- 会话恢复：重启后恢复上次打开的标签页
- 扩展：导入本地文件夹、`.zip` 或 `.crx` 扩展包，启用/停用、固定到工具栏，提供 Edge 风格扩展管理页与浏览器级扩展快捷键；弹出页和选项页在独立窗口打开
- 内部页：新标签页、设置、历史、下载、收藏、密码、扩展、关于，统一使用 `dsh://internal/*` 地址

![深色设置页](docs/screenshots/settings-dark.png)

![PDF 阅读器](docs/screenshots/pdf-viewer.png)

![PDF 打印](docs/screenshots/pdf-print.png)

![二维码](docs/screenshots/qr-code.png)

![扩展管理](docs/screenshots/extensions.png)

![登录记录](docs/screenshots/login-records.png)

![触屏布局](docs/screenshots/touch-shell.png)

![PDF 双指缩放](docs/screenshots/pdf-touch.png)

## 交付物

| 文件 | 说明 |
| --- | --- |
| `release/流光浏览器-1.4.0-安装包.exe` | 每用户 NSIS 安装包，无需管理员权限，安装时注册 PDF 文件关联 |
| `release/流光浏览器-1.4.0-便携版.zip` | 解压即用的便携版，数据保存在程序目录 `Data`，不写注册表、不改文件关联 |
| `release/win-unpacked/` | 未压缩的程序目录，便于调试或自行打包 |

安装包与便携版都已内置 Electron 运行时、Chromium、Node 运行环境，用户无需另外安装任何运行时。

运行 `npm run verify` 可输出三个交付物的大小与 SHA-256 校验值。

本次 1.4.0 构建的校验值：

| 文件 | 大小 | SHA-256 |
| --- | --- | --- |
| 安装包 | 139.0 MB | `797ca46b4ca85c5c88530ee387d2df71bd50765e13310804228325d462972d6f` |
| 便携版 zip | 181.1 MB | `92395d0513bff93efb636462a34fa2b3a0d76e6b418462f0955b7b4345937763` |
| 解包版 exe | 238.5 MB | `835f372a9d09eda6a1c226c84248512ddd5e521045282599556a580a91cb8271` |

历史版本 1.0.0、1.1.0、1.2.0、1.2.1、1.2.2、1.2.3、1.2.4 与 1.3.0 的安装包、便携 zip 与 SHA-256 清单分别归档在 `version/1.0.0/`、`version/1.1.0/`、`version/1.2.0/`、`version/1.2.1/`、`version/1.2.2/`、`version/1.2.3/`、`version/1.2.4/`、`version/1.3.0/`，不随 `release/` 发布。

## 安装与使用

### 安装版

1. 双击 `流光浏览器-1.4.0-安装包.exe`。
2. 选择安装目录（默认当前用户目录，无需管理员权限），按向导完成安装。
3. 从桌面或开始菜单启动“流光浏览器”。

程序未做代码签名，Windows SmartScreen 可能提示“Windows 已保护你的电脑”。点击“更多信息 → 仍要运行”即可。

数据目录：`%APPDATA%\流光浏览器`。卸载时默认保留该目录，避免误删书签、历史与密码；如需彻底清理，请在卸载后手动删除。

### 便携版

1. 将 zip **完整解压**到一个可写目录（不要只复制 exe）。
2. 双击目录内的 `流光浏览器.exe`。
3. 书签、历史、密码、设置和缓存都保存在同目录的 `Data` 文件夹。

便携模式由程序目录内的 `.portable` 标记文件启用。不要删除该文件，否则程序会改用 `%APPDATA%` 作为数据目录。若把便携版放在 `Program Files` 等只读位置，程序无法写入 `Data`，会明确提示“无法使用便携数据目录”并退出，不会静默改写用户数据目录。

便携版密码库使用主密码加密（scrypt + AES-256-GCM），首次保存密码时设置主密码，之后可随 `Data` 文件夹一起迁移到其他电脑。主密码不可找回。

登录记录使用独立的 AES-256-GCM 密钥加密，密钥与密文都放在 `Data`，不绑定当前 Windows 账户；复制整个 `Data` 文件夹到新电脑后，浏览器启动时会把 Cookie 恢复到 `persist:main` 会话，从而继续登录。密钥没有额外的主密码保护，请勿把 `Data` 文件夹交给不信任的人。

### 卸载

- 安装版：设置 → 应用 → 已安装的应用 → 流光浏览器 → 卸载；或运行安装目录内的 `Uninstall 流光浏览器.exe`。卸载时默认保留 `%APPDATA%\流光浏览器`。
- 便携版：直接删除整个程序文件夹。

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+T` / `Ctrl+W` | 新建标签页 / 关闭标签页 |
| `Ctrl+Shift+T` | 恢复最近关闭的标签页 |
| `Ctrl+L` | 聚焦地址栏 |
| `Ctrl+F` | 页面内查找 |
| `Ctrl+R` / `F5` | 刷新 |
| `Alt+←` / `Alt+→` | 后退 / 前进 |
| `Alt+Home` | 打开主页 |
| `Ctrl+H` / `Ctrl+J` | 历史记录 / 下载内容 |
| `Ctrl+Shift+O` | 收藏夹管理 |
| `Ctrl+Shift+B` | 显示/隐藏收藏夹栏 |
| `Ctrl+Shift+E` | 打开扩展管理 |
| `Ctrl+,` | 设置 |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | 下一个 / 上一个标签页 |
| `Ctrl+1` ~ `Ctrl+9` | 切换到第 1~9 个标签页 |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | 放大 / 缩小 / 重置缩放 |
| `F11` / `F12` | 全屏 / 开发者工具 |
| `Ctrl+P` | 打印 |

## 触屏操作

| 操作 | 功能 |
| --- | --- |
| 双指捏合/张开（网页） | 缩放网页，范围 25%~300%，与工具栏缩放、`Ctrl+滚轮` 共用缩放值 |
| 单指滑动（网页） | 正常滚动网页；双指距离变化很小时仍交给网页处理，不抢手势 |
| 双指捏合/张开（PDF） | 以两指中点为中心缩放 PDF，范围 40%~400% |
| 单指拖动（PDF） | 平移 PDF；松手后按速度惯性滚动 |
| 单指轻点、拖动、长按（标签） | 切换标签、拖动排序、长按 500ms 打开标签菜单 |
| 轻点标签关闭按钮 | 关闭标签；触屏下关闭按钮常显并放大 |

触摸屏在启动后首次真实触摸时自动启用触屏布局。PDF 设置中可打开“手指绘图”，用单指直接绘制批注；打开后双指仍用于缩放。

## 技术栈

- Electron 45.6.0，内置 Chromium 156.0.8078.114、Node 24.23.0
- TypeScript 5.9、React 19、Vite 7、electron-vite 6
- electron-builder 26：NSIS 安装包 + 便携 zip，安装版注册 PDF 文件关联
- PDF.js 6 渲染 PDF；qrcode 生成二维码；WebAuthn + Windows Hello 支持通行密钥；fflate 解压扩展包
- Vitest 单元测试、Playwright Electron 端到端测试

界面使用 React + 原生 CSS 构建；图标为自绘绿色星球 SVG，安装包、exe、界面保持一致。

## 开发

环境要求：Windows 10/11 x64、Node.js 22+（本机使用 Node 24.19.0）、npm。

```bash
npm install
npm run dev          # 开发模式
npm run typecheck    # TypeScript 检查
npm test             # Vitest 单元测试
npm run test:e2e     # Playwright 端到端测试（需先 npm run build）
npm run build        # 构建 out/
npm run dist         # 构建 NSIS 安装包 + 便携 zip
npm run icon         # 从 build/icon.svg 重新生成 icon.png / icon.ico
npm run verify       # 校验 release/ 下的交付物
```

单独构建：

```bash
npm run dist:installer   # 只构建 NSIS 安装包
npm run dist:dir         # 只生成 release/win-unpacked
npm run portable         # 生成解包目录并压缩便携 zip
```

## 目录结构

```
src/
  main/                 Electron 主进程：窗口、IPC、下载、权限、存储
    stores/             JSON 数据层（原子写入、损坏文件备份）
    services/           下载管理、权限管理、书签 HTML 解析
    extensions/         扩展导入/解包、清单解析、加载与快捷键管理
  preload/
    chrome.ts           暴露给界面 shell 的 window.liuguang API
    content.ts          注入网页的密码表单抓取/回填脚本
  renderer/             React 界面外壳与内部页
    src/browser/        标签页、主题、会话、命令等状态管理
    src/components/     标签栏、工具栏、地址栏、收藏夹栏、弹层、网页容器、扩展弹窗
    src/pages/          新标签页、设置、历史、下载、收藏、密码、扩展、关于、PDF 阅读器
    src/styles/         浅色/深色主题与全部界面样式
  shared/               类型、IPC 常量、URL 识别、PDF 路由、搜索引擎、扩展快捷键、格式化工具
build/                  图标源文件与生成资源
scripts/                图标生成、便携打包、冒烟测试、交付物校验
tests/unit/             Vitest 单元测试
tests/e2e/              Playwright 端到端测试
```

## 安全设计

- 渲染进程开启 `contextIsolation` 与 `sandbox`，关闭 `nodeIntegration`
- 网页只通过 `webview` 加载，强制 `http(s)` 与统一 `content` preload
- 主进程 IPC 校验调用来源，只有主窗口的 chrome renderer 可以调用
- 地址栏拒绝 `javascript:`、`data:`、`file:`、`blob:` 及未知协议
- 安装版密码使用 Electron `safeStorage`（Windows DPAPI）加密后落盘；便携版密码使用主密码派生密钥（scrypt N=32768）与 AES-256-GCM 加密，列表接口不返回明文
- 复制密码 30 秒后自动尝试清空剪贴板
- 便携版登录记录使用 AES-256-GCM 加密，密钥与密文均保存在 `Data`；删除站点记录只删除密文仓库中的条目，不清理当前会话 Cookie
- 退出清理可选清除历史、Cookie 和缓存
- 所有用户数据保存在本机，不做云同步、不上传
- PDF 在内部阅读器中加载，批注写入内存副本后再保存，避免网页脚本直接访问本地文件
- 通行密钥通过 Chromium 原生 WebAuthn 与 Windows Hello 完成，浏览器不接触私钥
- 扩展只能从本地导入，不自动从网络下载；解包与目录复制拒绝路径穿越和绝对路径，导入前展示来源与权限，扩展数据隔离在用户数据目录内

## 已知限制

- 内置 Chromium 156，比当前稳定版 Chrome 158 晚两个里程碑；极新的 Web 平台特性可能暂不可用
- 未包含 Widevine 等专有 DRM 组件，Netflix、Spotify 等受 DRM 保护的内容无法播放
- 扩展支持受 Electron 内核限制，仅支持解包扩展及 Electron 已实现的 Chrome API 子集；不保证 Chrome 应用商店扩展的完整功能，`chrome.commands`/`chrome.action` 不可用（快捷键为浏览器级“激活扩展”），依赖商店服务或专有 API 的扩展可能无法工作
- 不支持账号同步、自动更新
- 安装包未做代码签名，首次运行会出现 SmartScreen 提示
- 密码管理器提供基础保存/回填/查看能力，不含弱密码检测或泄露检测；便携版忘记主密码后无法恢复密码库
- 登录记录只镜像 Cookie，不包含 localStorage、IndexedDB 等站点存储；个别依赖这些存储、绑定设备指纹或需要二次验证的网站，跨机后仍可能要求重新登录
- 登录记录密钥与密文同放 `Data`，没有主密码保护；拿到 `Data` 的人可以解密其中的 Cookie。删除站点记录不会退出当前浏览器；如果站点仍在活跃登录并更新 Cookie，之后可能再次被记录
- 仅提供 Windows x64 构建
- 通行密钥需要系统已启用 Windows Hello；无 Windows Hello 时只能使用外部安全密钥或取消
- PDF 批注保存时展平到页面内容中，保存后不能像标准 PDF 注释那样再次编辑
- 安装版注册 `.pdf` 关联，但不会强制设为默认应用，需在 Windows 设置中确认
- PDF 打印预览按位图渲染，页数很多或页面很大的文档在生成预览时会稍慢；打印仍由系统打印栈完成

## 测试

- 88 个 Vitest 单元测试：URL 识别、搜索、主题、格式化、PDF 路由/页码范围、书签 HTML 导入导出、设置/书签/历史存储、密码库加解密与迁移、登录记录加密/恢复/删除、扩展清单解析/压缩包解包/快捷键匹配、触屏能力检测、PDF 双指缩放/平移/惯性/边界夹取
- 20 个 Playwright 端到端用例：启动、网页加载、查找、标签页、历史、收藏、主题、翻译、PDF 预览/批注/搜索/保存、PDF 打印配置页与页码范围/更多设置、QR 生成/复制/下载/外点关闭、下载与下载弹窗、密码保存/回填、刷新后重新回填、延迟渲染表单回填、多账号选择、权限询问、会话恢复、扩展导入/内容脚本注入/弹出页/快捷键/停用、便携版登录记录加密与跨数据目录恢复/按站点删除、触屏布局与命中区、PDF 双指缩放/单指平移、标签长按/触摸排序/触摸关闭、网页双指缩放
- 另有 PDF 链接/附件导航、PDF 另存为、真实 Windows 系统打印对话框、Passkey 账号选择、安装版 PDF 关联启动、便携版主密码库、安装版扩展导入/内容脚本注入/停用等冒烟脚本
- 安装包、便携版、解包版均做了实际启动冒烟测试；安装/卸载、开始菜单/桌面快捷方式、PDF 关联与卸载清理均在本机验证

详见 `docs/ARCHITECTURE.md` 与 `docs/TESTING.md`。

## License

MIT
