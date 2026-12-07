# 架构说明

## 进程与页面结构

```
主进程 (src/main)
├─ BrowserWindow（chrome shell）
│  ├─ preload/chrome.ts → window.liuguang
│  └─ React 界面：标签栏 / 工具栏 / 收藏夹栏 / 内部页 / 各类弹层
├─ webview（每个网页标签一个 guest）
│  └─ preload/content.ts（隔离世界：密码表单抓取/回填、划词翻译卡片）
├─ 内部页：PDF 阅读器 / 新标签页 / 设置 / 历史 / 下载 / 收藏 / 密码 / 关于
├─ persist:main 会话：Cookie、缓存、权限、下载、WebAuthn、扩展
├─ 扩展：session.extensions.loadExtension，弹出页/选项页独立 BrowserWindow
├─ 便携版登录记录：AES-256-GCM Cookie 仓库，启动时恢复到 persist:main
└─ JSON 数据层 + safeStorage / 便携密码库
```

采用“单窗口 + 多 webview”而不是多 BrowserWindow：

- 标签栏、地址栏、弹层天然覆盖在网页之上，不需要处理跨窗口层级
- 切换标签只切换可见性，保留页面状态，速度快
- 所有标签共享 `persist:main` 会话，登录状态与 Cookie 行为接近主流浏览器

内部页不是独立协议或独立窗口，而是 chrome renderer 内的 React 路由页面，地址显示为 `dsh://internal/<route>`。这样可以复用 `window.liuguang` API，避免自定义协议与跨 origin 通信的复杂度。网页标签与内部页标签统一放在标签栏中。

## 关键文件

| 路径 | 职责 |
| --- | --- |
| `src/main/index.ts` | 应用生命周期、窗口、IPC、会话、快捷键、右键菜单、PDF 载入/保存/打印、打印机列表与系统对话框、通行密钥桥接 |
| `src/main/window-state.ts` | 窗口位置/大小/最大化状态持久化 |
| `src/main/stores/json-store.ts` | 通用 JSON 存储：默认值合并、损坏备份、临时文件+rename 原子写 |
| `src/main/stores/*.ts` | 设置、书签、历史、下载、密码、登录记录、权限、会话 |
| `src/main/stores/password-crypto.ts` | 便携密码库 scrypt 派生与 AES-256-GCM 加解密 |
| `src/main/stores/login-records.ts` | 便携版 Cookie 加密镜像：AES-256-GCM 仓库、启动恢复、Cookie 变化监听、按站点删除 |
| `src/main/extensions/manager.ts` | 扩展导入/更新/删除、加载到会话、工具栏固定、快捷键、弹出页与选项页窗口 |
| `src/main/extensions/manifest.ts` | 扩展清单解析、本地化名称/描述、权限分类、页面路径与图标解析 |
| `src/main/extensions/archive.ts` | `.crx` 头解析、Zip 安全解包、暂存目录文件复制与清单根定位 |
| `src/main/extensions/store.ts` | 扩展记录（稳定 key、目录、启用/固定、快捷键）持久化 |
| `src/shared/extensions.ts` | 扩展快捷键规范化、保留键判断、输入事件匹配 |
| `src/main/services/translate.ts` | 必应翻译请求、语言识别与目标语言映射 |
| `src/shared/pdf.ts` | PDF URL/本地路径识别、内部阅读器路由与文件名 |
| `src/shared/print.ts` | 打印纸张尺寸、页码范围解析与校验、每张纸页数分组、打印张数计算 |
| `src/main/services/downloads.ts` | `will-download` 接管、路径去重、进度节流、暂停/继续/取消 |
| `src/main/services/permissions.ts` | 权限请求队列、30 秒超时拒绝、记住选择 |
| `src/main/services/bookmark-html.ts` | Netscape 书签 HTML 解析与导出 |
| `src/preload/chrome.ts` | 通过 contextBridge 暴露类型化 API，订阅主进程事件 |
| `src/preload/content.ts` | 网页侧密码表单探测、提交抓取、自动回填、双指缩放手势转发 |
| `src/renderer/src/browser/BrowserProvider.tsx` | 标签页、导航、会话、主题、下载、命令等全部前端状态 |
| `src/renderer/src/components/WebviewPane.tsx` | webview 创建、事件绑定、导航同步、密码/历史/查找集成、网页双指页面缩放 |
| `src/renderer/src/pages/PdfPage.tsx` | PDF.js 渲染、批注图层、搜索/缩放/旋转/翻译、保存/另存为、打印预览生成、触屏捏合/平移 |
| `src/renderer/src/components/PdfPrintDialog.tsx` | Chrome 风格打印配置页：打印机、份数、布局、页码、颜色、双面、更多设置与系统对话框 |
| `src/renderer/src/components/QrDialog.tsx` | 页面/链接二维码展示、复制链接、保存 PNG |
| `src/renderer/src/components/Overlays.tsx` | 保存密码、权限、通行密钥账号选择等全局浮层 |
| `src/renderer/src/pages/ExtensionsPage.tsx` | Edge 风格扩展管理页：已安装列表、搜索、开发者模式、详情、快捷键 |
| `src/renderer/src/components/ExtensionsPopover.tsx` | 工具栏扩展弹窗：固定扩展、启停、管理入口 |
| `src/renderer/src/lib/touch.ts` | 触摸能力检测、`html.touch-ui` 布局标记与首次真实触摸重评估 |
| `src/renderer/src/lib/pdf-gesture.ts` | PDF 手势纯函数：阈值、捏合缩放/焦点保持、平移夹取、惯性衰减 |
| `src/renderer/src/components/TabStrip.tsx` | 标签栏：HTML5 鼠标拖拽与触摸长按/拖动排序 |

## 数据流

### 导航

1. 地址栏提交 → `classifyInput()` 判断为 URL、搜索、内部页或危险协议。
2. URL 标签：更新标签状态 → 已存在的 webview 执行 `loadURL`。
3. 内部页标签：替换为同 id 的 internal 标签，React 渲染对应页面；地址栏显示 `dsh://internal/<route>`。
4. webview 的 `did-navigate` / `did-navigate-in-page` / `page-title-updated` 事件把 URL、标题、前进后退状态同步回标签栏。
5. `did-finish-load` 写入历史、按 origin 查询密码并回填。

### 密码

1. `content.ts` 在捕获阶段监听 `submit`，读取表单中最多两个密码字段与用户名。
2. 通过 `ipcRenderer.sendToHost('lg:password-captured', payload)` 发给宿主 webview。
3. `WebviewPane` 收到 `ipc-message` 后交给 `BrowserProvider` 弹出保存提示。
4. 用户确认后调用 `passwords.save`。安装版用 `safeStorage.encryptString`（DPAPI）加密写入 `passwords.json`；便携版用主密码派生密钥加密写入 `passwords-vault.json`。
5. 页面加载完成时，主进程按 origin 返回匹配项；渲染进程调用 `reveal` 取明文，再通过 `webview.send('lg:password-fill')` 回填空字段。匹配到多个账号时，content preload 显示账号选择浮层，选择后填充。
6. 列表接口只返回用户名、站点、时间等公开字段；明文仅在“显示/复制”时按需解密。
7. 便携版首次保存密码时设置主密码（至少 8 位），旧 DPAPI 条目会迁移进密码库并把原文件改名为 `passwords.json.dpapi-backup`。密码库锁定时 `reveal` / `save` 返回 `VAULT_LOCKED`，界面弹出解锁框，解锁后自动重试挂起的自动填充或保存。

### 登录记录（仅便携版）

1. 检测到便携模式且设置开关打开时，`LoginRecordsStore` 读取 `login-records.key`（不存在则生成 32 字节随机密钥），解密 `login-records.json`。
2. 启动时先调用 `restore(persist:main)`，用 `session.cookies.set()` 把仓库中的 Cookie 写回；host-only Cookie 不传 domain，会话 Cookie 不传 expirationDate，`no_restriction` 强制 secure。
3. `attach()` 监听 `session.cookies.on('changed')`：新增/更新写入仓库，`cause` 为 `expired`/`evicted` 且值为空时删除。仓库按注册域名（去掉前导点、小写）分组，以 domain + path + name 去重。
4. 写入经 800ms 防抖，临时文件 + rename 落盘；损坏文件备份为 `.corrupt-<时间戳>` 并回退空仓库。
5. 设置页通过 `loginRecords.status/list/remove/clear` 查看站点、按站点删除或全部清除；删除只改仓库，不调用 `cookies.remove`，因此当前浏览器不会退出登录。关闭开关会移除监听并停止记录。

### 翻译

1. 页面加载完成后，content preload 读取 `document.documentElement.lang` 与简单文本启发式判断主语言。
2. 当主语言与设置的目标语言不同，工具栏显示翻译按钮；目标语言选择“跟随系统”时使用系统语言。
3. 整页翻译由主进程请求必应翻译接口，按文本节点批量翻译后替换页面文本，并保留原文供一键还原；不做双语对照。
4. 选中文字时在页面上显示“将所选内容转换为 …”浮层；网页空白处右键菜单提供“翻译为 …”。
5. 目标语言保存在 `settings.json`，文案随语言名称变化。

### PDF

1. 主进程用 `isPdfUrl()` 识别 `.pdf` 导航与 `Content-Disposition: attachment` 下载，`openPdfInViewer()` 向界面发送 `ui:open-pdf`，把当前标签替换为 `dsh://internal/pdf?source=...` 内部标签。
2. `PdfPage` 通过 `pdf:load` 让主进程读取 http(s) 或本地文件，使用 PDF.js 渲染 canvas 与文本层。
3. 绘图、荧光笔、文字批注保存在独立 overlay；保存时用 pdf-lib 把批注展平写入页面内容，再通过 `pdf:save` 覆盖原文件或弹另存为对话框。
4. 打印时 `PdfPage` 先把选中页与批注渲染成预览图，`PdfPrintDialog` 负责打印机、份数、纵横布局、页码范围、颜色、单双面、纸张大小、缩放与每张纸页数；确认后把页面拼成打印 HTML，由主进程隐藏的 `BrowserWindow` 调用 `webContents.print()`，可选择静默打印或打开 Windows 系统打印对话框。
5. 文档翻译按页提取文本后调用必应翻译，译文显示在右侧面板，不修改原 PDF。

### 二维码

1. 工具栏菜单、链接右键菜单或页面空白右键菜单发送 `ui:show-qr`，携带 URL 与标题。
2. `QrDialog` 用 qrcode 生成 canvas，可复制链接；保存图片通过 `app:save-qr-image` 交给主进程写入下载目录，避免网页/渲染进程直接写文件。

### 通行密钥（Passkey）

1. 网页发起 WebAuthn 时，Chromium 在 `persist:main` 会话触发 `select-webauthn-account`。
2. 主进程把凭据列表发给界面，展示账号选择浮层，并用 90 秒定时器兜底取消。
3. 用户选择后回传 credentialId，主进程调用 Chromium 回调；实际签名与 Windows Hello 验证由 Chromium/系统完成，浏览器不读取私钥。

### 扩展

1. 用户从扩展管理页选择本地文件夹、`.zip` 或 `.crx`。主进程在 `extensions/.staging` 下建立临时目录；文件夹走受控递归复制，压缩包先校验 CRX 魔数与头部，再用 fflate 解包，拒绝绝对路径和 `..` 路径穿越。
2. 在暂存目录定位 `manifest.json`，解析名称、版本、Manifest V2/V3、权限、弹出页/选项页、图标与命令；首次安装先弹出权限确认。
3. 以「清单 key 或名称哈希」生成稳定 key，把扩展目录整体移动到 `extensions/<key>`；更新同名扩展时复用 key 和目录，旧目录先备份，加载失败则回滚。
4. 启用状态调用 `session.extensions.loadExtension(dir, { allowFileAccess: false })` 加载到 `persist:main`，因此所有网页标签共享该扩展；停用或删除时从会话卸载并关闭其弹出页/选项页。
5. 工具栏固定列表来自扩展记录；点击固定图标或按扩展快捷键调用 `activate()`：优先打开 `action.default_popup`，其次打开选项页，都没有时跳转扩展管理页。
6. `chrome.commands` 与 `chrome.action` 在 Electron 内核中不可用。浏览器只把扩展清单里的 `commands` 作为说明展示；实际快捷键是浏览器级「激活扩展」，由主窗口和各扩展窗口的 `before-input-event` 匹配，录制时拒绝与浏览器快捷键冲突或重复的组合。

### 触屏与手势

1. 启动时 `touch.ts` 同时检查 `navigator.maxTouchPoints` 与 `(any-pointer: coarse)`，在 `documentElement` 上设置 `touch-ui`；混合设备额外标记 `touch-primary`/`touch-hybrid`。若窗口创建后才接入触摸屏，首次真实 `pointerdown` 会重新评估并切换布局。
2. 触屏样式集中在 `app.css` 的 `html.touch-ui` 段：标签栏 44px、工具栏 54px、按钮约 40px 命中区、关闭/删除等悬停操作常显、菜单限高可滚动、收藏夹栏横向滚动；所有按钮使用 `touch-action: manipulation`。
3. 标签栏只对 `pointerType === 'touch'` 接管：移动超过约 10px 进入排序，按住约 500ms 打开原有标签菜单；拖动或长按后短暂抑制 click，避免误切换/误关闭。鼠标仍走 HTML5 拖放。
4. PDF 阅读器监听 `.pdf-scroll` 上的 pointer 事件：单指平移，第二指按下立即进入捏合；捏合期间用 `.pdf-pages` 的 CSS transform 做预览，滚动位置随两指中点移动，手势结束后一次性提交缩放并校正滚动，松手后单指平移按速度做惯性滚动。纯函数在 `pdf-gesture.ts` 中单测。
5. 网页缩放由 `content.ts` 在文档捕获阶段监听双指距离，变化不足 10% 时不接管，保证双指滚动仍可用；超过阈值后阻止默认触摸并 `sendToHost('lg:pinch-zoom', { ratio })`，`WebviewPane` 按比例调整 `webview.setZoomFactor()`（0.25~3）并同步标签缩放值。

### 下载

主进程对 `persist:main` 会话监听 `will-download`。若设置要求询问路径，使用 `setSaveDialogOptions`；否则用 `setSavePath` 写入下载目录，并对同名文件追加 `(1)`、`(2)`。进度事件 140ms 节流后写入 `downloads.json` 并推送给界面。应用启动时把未完成的下载标记为 `interrupted`。

### 权限

`setPermissionRequestHandler` 对全屏、剪贴板写入自动允许，对外部打开、屏幕捕获自动拒绝；其余权限先查 remembered setting，再向界面发起请求。请求 30 秒未响应自动拒绝。选择“记住”时写入 `permissions.json`。

## 安全边界

- chrome shell 与网页 guest 都启用 `contextIsolation`、`sandbox`，关闭 Node 集成。
- `will-attach-webview` 强制覆盖 preload、partition、安全开关，避免页面通过属性降级。
- 所有 `ipcMain.handle` 通过 `assertTrusted` 校验发送方 webContents 必须是主窗口。
- 地址栏拒绝危险协议；webview 的 `will-navigate` 只允许 `http(s)`、`blob`、`data`、`about`，`mailto/tel` 交给系统。
- 外链、`window.open` 不新建不受控窗口，而是转成普通标签。
- 用户数据目录可被 `LIUGUANG_USER_DATA` 覆盖，仅用于测试隔离；打包版默认不使用。
- 便携密码库使用 scrypt（N=32768、r=8、p=1）派生 256 位密钥，AES-256-GCM 加密，verifier 用 `timingSafeEqual` 校验；主密码与明文不落盘。
- 便携版登录记录使用独立 32 字节密钥与 AES-256-GCM 加密，密钥与密文同放 `Data`，不绑定 Windows 账户；启动时通过 `session.cookies.set` 恢复到 `persist:main`，HttpOnly/会话 Cookie 由主进程处理，页面脚本无法读取仓库。删除记录只删除仓库条目，不清理当前会话 Cookie。
- 翻译请求只发送待翻译文本与语言代码，不发送 Cookie 或其他浏览数据。
- PDF 文件由主进程读取后以字节传给阅读器；渲染进程不获得任意文件系统权限。
- 打印 HTML 写入临时目录，大小上限 120 MB，打印完成后延迟删除；打印机列表只读取系统名称与默认标记。
- 保存二维码图片只接受 PNG data URL，并由主进程限制写入下载目录。
- 通行密钥私钥始终由 Chromium/系统密钥存储管理，界面仅传递 credentialId。
- 扩展只从本地导入，不自动联网下载；导入前确认权限，读取清单限制图标与解包大小，压缩包与文件夹路径做穿越/绝对路径校验。
- 扩展加载使用 `allowFileAccess: false`，扩展页面禁止挂载 webview；弹出页与选项页开启 `sandbox`/`contextIsolation`，外部导航转交普通标签。
- 扩展的运行时能力仍由 Electron/Chromium 沙箱约束；不校验 CRX 发布者签名，仅解包内容。

## 存储文件

安装版位于 `%APPDATA%\流光浏览器`，便携版位于程序目录 `Data`。便携模式由 exe 同目录 `.portable` 标记启用；标记存在但 `Data` 不可写时程序报错退出，不回退到 AppData：

| 文件 | 内容 |
| --- | --- |
| `settings.json` | 主题、强调色、搜索引擎、主页、下载目录、隐私选项 |
| `bookmarks.json` | 扁平书签/文件夹节点，含 parentId、order |
| `history.json` | 最近 5000 条记录，按 URL 去重 |
| `downloads.json` | 最近 1000 条下载记录 |
| `passwords.json` | 安装版：用户名、origin、DPAPI 加密后的密码密文 |
| `passwords-vault.json` | 便携版：salt、verifier 与 AES-256-GCM 加密的账号条目 |
| `passwords.json.dpapi-backup` | 便携版首次创建密码库后保留的旧 DPAPI 文件 |
| `login-records.json` | 便携版：AES-256-GCM 加密的 Cookie 仓库（按域名分组） |
| `login-records.key` | 便携版：登录记录加密密钥（32 字节） |
| `permissions.json` | 按 origin + 权限保存的 allow/block |
| `extensions.json` | 已安装扩展的稳定 key、目录、启用/固定状态、快捷键与清单快照 |
| `extensions/<key>/` | 解包后的扩展文件；`.staging/` 用于导入、更新备份与失败回滚 |
| `session.json` | 标签页、活动标签、最近关闭的标签 |
| `window-state.json` | 窗口尺寸、位置、最大化状态 |

写入使用临时文件 + rename；Windows 上 rename 失败时回退为复制。读取到损坏 JSON 时把原文件备份为 `.corrupt-<时间戳>` 并回退默认值，避免启动崩溃。

## 打包

`electron-builder.yml` 只打包 `out/**/*` 与 `package.json`，开启 asar 与最大压缩：

- NSIS：每用户安装、可选目录、不允许提权、桌面/开始菜单快捷方式、中文界面、注册 `.pdf` 文件关联（不强制设为默认）
- 便携 zip：复制 `release/win-unpacked`，写入 `.portable` 标记和说明文件后用 7-Zip 压缩
- 安装包与便携版均包含 Electron 运行时，目标机器不需要 Node.js 或 npm

## 已知取舍

- 使用 webview 而非 WebContentsView：开发成本低、覆盖层容易实现；代价是每个标签一个 guest 进程，内存占用高于共享进程方案。
- 内部页与浏览器外壳同 renderer：路由简单、API 直连；代价是内部页不属于独立安全域。
- 密码抓取在网页 preload 中进行：兼容性好；但不是完整的密码管理器，不处理验证码、多步登录和 iframe 登录。
- 便携版登录记录只镜像 Cookie，不包含 localStorage/IndexedDB、设备指纹与站点风控状态；跨机后个别站点仍可能要求重新登录或二次验证。密钥与密文同放 `Data`，没有主密码保护。
- 便携版密码库依赖主密码：可跨机迁移，但忘记主密码无法恢复；安装版保持 DPAPI，换机后密码不可解密。
- 翻译依赖必应在线接口：离线不可用，接口变动可能影响结果；不翻译 iframe 与图片内文字。
- PDF 批注在保存时展平，不能像标准 PDF 注释对象那样再次编辑；文档翻译只显示译文，不回写页面。
- 通行密钥依赖 Chromium 的 WebAuthn 实现和 Windows Hello，自动化测试只能验证账号选择桥接，无法代替真实指纹/PIN 验证。
- 扩展受 Electron 支持范围限制：只支持解包扩展与 Electron 已实现的 Chrome API 子集，不支持 `chrome.commands`/`chrome.action` 原生命令分发，也不校验商店签名；依赖商店服务、原生消息或未实现 API 的扩展可能无法工作。
- 网页触屏缩放采用浏览器页面缩放（zoomFactor），而不是 Chromium 原生 visual zoom：在 Electron webview 中后者无法由触摸/自动化可靠触发。页面缩放对布局与文本清晰度的影响与桌面缩放一致；需要精细画布手势的网站，在双指距离变化超过 10% 后会由浏览器接管。
- 触屏布局依赖真实触摸或系统触摸能力上报；仅用鼠标操作的设备不会启用放大布局。支持 Windows 触摸屏与精密触控板，不包含手写笔压感等专有特性。
- 没有实现账号同步、自动更新和 DRM，这些需要额外的原生组件或服务端能力。
