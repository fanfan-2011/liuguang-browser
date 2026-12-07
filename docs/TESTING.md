# 测试报告

测试日期：2026-12-07  
测试环境：Windows 10 专业版 19045 x64、Node.js 24.19.0、npm 11.17.0  
应用版本：流光浏览器 1.4.0（Electron 45.6.0 / Chromium 156.0.8078.114）

## 自动化测试

### 单元测试（Vitest）

```bash
npm test
```

结果：**15 个测试文件、88 个用例全部通过**。

覆盖内容：

- `tests/unit/url.test.ts`：空输入、裸域名、localhost/私网地址、host:port 路径、http(s)、搜索词、自定义引擎、危险协议、内部页路由、host 展示、hash 去除
- `tests/unit/shared.test.ts`：字节格式化、截断、搜索引擎 URL 编码与回退、引擎名称、系统/显式主题、强调色清单
- `tests/unit/bookmark-html.test.ts`：Netscape HTML 嵌套文件夹解析、危险 URL 过滤、HTML 实体、导出与往返
- `tests/unit/stores.test.ts`：设置非法值清洗与持久化、never-save 去重、书签级联删除、文件夹环路防护、空 URL 拒绝、历史去重/hash/访问计数/范围清理
- `tests/unit/translate.test.ts`：语言代码映射、目标语言校验与搜索页标签
- `tests/unit/password-crypto.test.ts`：便携密码库加解密、错误主密码、密文篡改检测、IV 唯一性
- `tests/unit/passwords-store.test.ts`：便携密码库创建/保存/锁定/重开/解锁、DPAPI 旧条目迁移并保留备份
- `tests/unit/login-records-store.test.ts`：AES-256-GCM 落盘与重载、HttpOnly/host-only/会话 Cookie 恢复、Cookie 变化增删、按站点删除与清空不影响 live Cookie、非便携禁用与关闭开关移除监听、损坏仓库备份
- `tests/unit/pdf.test.ts`：PDF URL、本地路径、附件响应与内部阅读器路由
- `tests/unit/print.test.ts`：页码范围解析与校验、奇偶页、区间折叠、每张纸页数分组、纸张尺寸
- `tests/unit/extensions-shared.test.ts`：快捷键规范化、保留键判断、键盘事件与输入法事件匹配
- `tests/unit/extensions-manifest.test.ts`：MV2/MV3 清单解析、权限与主机权限分离、本地化文案、页面路径与图标优先级、非法清单与路径穿越拒绝
- `tests/unit/extensions-archive.test.ts`：CRX2/CRX3 头解析、截断/未知版本、Zip 安全解包、单层包装目录、绝对路径与 `..` 拒绝、缺清单报错
- `tests/unit/touch.test.ts`：触摸能力判断（`maxTouchPoints`、粗指针、两者组合）
- `tests/unit/pdf-gesture.test.ts`：距离/中点/捏合距离、单指阈值、缩放上下限、缩放焦点保持、双指平移、滚动边界夹取、惯性衰减

### 端到端测试（Playwright）

```bash
npm run build
npm run test:e2e
```

结果：**20 个用例全部通过**。

覆盖内容：

1. 启动、新标签页、空地址栏、地址栏打开网页、webview 加载
2. 页面内查找、高亮结果、新建标签、历史写入、关闭标签、`Ctrl+Shift+T` 恢复
3. 收藏当前页、设置页、深色/浅色切换、强调色切换、设置持久化
4. 整页翻译：外语页面显示翻译按钮、翻译为中文、一键还原原文
5. PDF 阅读器：预览、绘图批注、文字批注、搜索、保存回原文件；网页内点击 PDF 链接与地址栏打开附件 PDF 均进入内部阅读器且地址栏正确
6. QR 代码：工具栏菜单生成、复制链接、保存 PNG、点击外部关闭
7. 下载文件写入自定义下载目录、下载记录完成状态、文件内容校验
8. 下载小弹窗：列表、打开文件/文件夹、删除文件、更多菜单、点击外部关闭
9. 登录表单抓取、保存密码提示、DPAPI 加密存储、明文校验、再次访问自动回填，同 URL 刷新后再次回填
10. 登录表单延迟 2.5 秒渲染时仍自动回填，提交后不重复弹出保存提示
11. 多个已保存账号的自动填充选择浮层、选择后填充、页面空白点击关闭
12. 通知权限请求弹窗、允许后页面获得 granted、点击外部拒绝并关闭
13. 关闭并重启应用后恢复标签页数量与活动标签
14. PDF 打印配置页：打开弹窗、打印张数、预览 sheet、仅奇数页、展开更多设置显示纸张大小/每张纸页数、取消关闭；不触发真实打印
15. 扩展：开发者模式加载已解压扩展、内容脚本注入网页、打开弹出页、录制快捷键并由真实输入事件触发弹出页、导入 zip 后更新、停用扩展
16. 触屏：首次真实触摸启用 `html.touch-ui`、工具栏按钮高度达到触控命中区、标签关闭按钮常显
17. 触屏 PDF：双指张开使阅读器缩放到 150% 以上且焦点滚动生效，单指上拖产生滚动位移
18. 触屏标签：长按 650ms 打开标签菜单，触摸拖动把“设置”标签移到首位，触摸关闭按钮减少标签数量
19. 触屏网页：独立应用实例与本地页面，通过 CDP 双指手势让网页缩放因子超过 1.15
20. 便携版登录记录：实例 A 写入 HttpOnly Cookie 并加密落盘，仅复制 `login-records.json`/`login-records.key` 到实例 B 后恢复登录；设置页显示站点，按站点删除后仓库清空且当前浏览器 Cookie 仍在

说明：Playwright 对 Electron `webview` guest 的 `fill` 不会真正写入输入框，因此密码用例使用原生 value setter + input 事件模拟用户输入；快捷键用例通过主进程 `sendInputEvent` 走真实的 `before-input-event` 路径。两者都不是产品代码的特例。

## 打包与安装验证

### 打包

```bash
npm run dist
npm run verify
```

产物：

- `release/流光浏览器-1.4.0-安装包.exe`
- `release/流光浏览器-1.4.0-便携版.zip`
- `release/win-unpacked/流光浏览器.exe`

`npm run verify` 会检查文件是否存在、大小是否正常、计算 SHA-256，确认便携 zip 包含 `.portable` 与 `resources/app.asar`，并检查 `app.asar` 内含 `fflate`（扩展导入依赖）。

### 解包版冒烟

通过 Playwright 启动 `release/win-unpacked/流光浏览器.exe`：

- 主窗口 1280×820，`.app-shell` 正常渲染
- `app.info()` 返回 version 1.4.0、Electron 45.6.0、Chromium 156.0.8078.114、Node 24.23.0
- 数据目录为 `%APPDATA%\流光浏览器`
- 地址栏打开 example.com，页面加载，标签标题更新

打包版密码冒烟（`node scripts/smoke-packaged-password.mjs`）在隔离数据目录中打开本地登录页，验证：

- 提交登录表单后出现保存密码提示
- 保存后 `passwords.list()` 返回正确 origin 与用户名，密文经 DPAPI 落盘
- 重新打开登录页后用户名和密码均自动回填

### 便携版

把 `release/win-unpacked` 复制到临时目录并写入 `.portable`，启动后：

- `app.info().portable === true`
- `userData` 位于程序目录 `Data`
- 新标签页正常渲染
- 首次保存密码时弹出主密码设置框，设置后密码写入 `passwords-vault.json`
- 重启后密码库为锁定状态，解锁后旧账号可自动填充
- 运行 `node scripts/smoke-portable-vault.mjs` 完整验证：复制程序到临时目录并写入 `.portable`、首次启动、设置主密码、新增账号、立即锁定、错误主密码被拒绝、密文落盘不含明文、把整个程序目录改名后重启仍会自动弹出解锁框且账号保留（跨目录迁移）
- 运行 `node scripts/smoke-portable-zip.mjs` 直接解压发布的便携 zip 到临时目录：校验顶层目录与 `.portable`/exe、启动后 `app.info()` 版本为 1.4.0、`portable=true`，且 `userData` 位于解压目录的 `Data`
- 登录记录跨数据目录：`tests/e2e/login-records.spec.ts` 在便携模式下写入 HttpOnly Cookie，只复制 `login-records.json` 与 `login-records.key` 到第二个数据目录（不复制 Chromium profile），新实例仍携带登录 Cookie；设置页按站点删除后仓库清空，当前实例 Cookie 保持不变
- 若 `Data` 不可写，程序会提示“无法使用便携数据目录”并退出，不回退 AppData（代码路径，未单独做只读介质实测）

### 安装/卸载

使用安装包静默安装到临时目录：

```powershell
Start-Process .\release\流光浏览器-1.4.0-安装包.exe -ArgumentList '/S','/D=D:\...\install-test' -Wait
```

验证：

- 安装目录生成 `流光浏览器.exe`、`resources/app.asar`、卸载程序
- 开始菜单快捷方式与桌面快捷方式创建成功（桌面路径可能被系统重定向）
- HKCU 卸载注册项显示 DisplayName = 流光浏览器、DisplayVersion = 1.4.0
- `.pdf` 文件关联注册到安装目录的 `流光浏览器.exe`，当前默认打开方式仍由系统用户选择决定
- 运行 `node scripts/smoke-installed.mjs` 启动安装版：`app.info()` 返回 version 1.4.0、Electron 45.6.0、Chromium 156.0.8078.114、Node 24.23.0，`portable=false`，数据目录为 `%APPDATA%\流光浏览器`，并实际加载 example.com
- `node scripts/smoke-installed-pdf.mjs` 带 PDF 路径启动安装版，PDF 标签被激活并完成首屏渲染
- 静默卸载后安装目录、开始菜单/桌面快捷方式、HKCU 注册项与 `.pdf` 关联项均被删除
- `%APPDATA%\流光浏览器` 按配置保留（`deleteAppDataOnUninstall: false`）

## 手工检查项

- 透明标题栏与原生最小化/最大化/关闭按钮位置，标签栏右侧留白 142px
- 浅色/深色主题、5 种强调色、系统主题跟随
- 收藏夹栏空状态、内部页导航、菜单弹层、站点信息弹层
- 地址栏新标签页为空、内部页显示 `dsh://internal/*`
- 网页右键菜单、查找栏、缩放、开发者工具
- 下载暂停/继续/取消与文件夹显示
- 真实 SPA 登录页（fnOS、腾讯云）自动填充：先加载后渲染表单时仍填入账号和密码，刷新后再次填充，提交后不再重复提示保存
- 绿色星球图标在任务栏、窗口、安装包与关于页一致
- 翻译按钮、划词浮层、右键翻译与目标语言切换
- 密码多账号浮层、密码库设置/锁定/解锁
- PDF 工具栏图标、绘图/荧光笔/文字批注、搜索、旋转、缩放、打印、另存为、文档翻译、文档属性
- PDF 打印配置页：默认打印机通过 `reg.exe` 读取（避免 PowerShell 启动延迟）、打印机/份数/布局/页码范围/颜色/双面、更多设置的纸张/缩放/每张纸页数、预览张数与实际选择一致、系统打印对话框可打开
- QR 弹窗的生成、复制链接、保存 PNG、点击外部关闭
- 通行密钥账号选择、取消与 90 秒超时
- 网页右键菜单的返回/前进/刷新/另存为/打印/QR/翻译
- 扩展管理页：导入文件夹/zip/crx、首次安装权限确认、启停、固定到工具栏、详情、打开文件夹、删除、开发者模式
- 扩展快捷键录制、清除、冲突提示，以及按快捷键打开弹出页/选项页
- 扩展弹出页尺寸与定位、点击外部或 Escape 关闭、外部链接转为普通标签
- 扩展在真实网站上的内容脚本注入与停用后停止生效
- 触屏布局：标签栏/工具栏高度、按钮命中区、关闭按钮常显、菜单滚动、收藏夹栏横向滚动
- 触屏手势：标签长按菜单、拖动排序、触摸关闭；PDF 双指捏合（以中点为中心）、单指平移与惯性；网页双指缩放与工具栏缩放同步
- PDF 设置中的“手指绘图”开关：开启后单指绘制、双指缩放不冲突
- 混合设备（触摸屏 + 鼠标）上触摸后切换布局，鼠标操作和悬停行为保持正常

## 专项冒烟脚本

- `node scripts/smoke-pdf.mjs`：PDF 渲染页数、绘图/文字批注、缩放/旋转、保存、搜索 2 处、文档属性
- `node scripts/smoke-pdf-url.mjs`：地址栏 PDF、网页内 PDF 链接、`Content-Disposition: attachment` 附件 PDF 均进入内部阅读器
- `node scripts/smoke-pdf-saveas.mjs`：另存为输出有效 `%PDF-` 文件，批注一并写入
- `node scripts/smoke-qr.mjs`：网页右键菜单出现 QR 项，生成二维码并点击外部关闭
- `node scripts/smoke-passkey.mjs`：通行密钥账号选择、选择回调、取消回调、能力信息
- `node scripts/smoke-portable-vault.mjs`：便携版主密码库创建、锁定、错误密码、迁移重启
- `node scripts/smoke-installed.mjs`：安装版启动与版本/数据目录检查（版本从 `package.json` 读取）
- `node scripts/smoke-portable-zip.mjs`：解压正式便携 zip、便携模式与 `Data` 目录校验
- `node scripts/smoke-installed-pdf.mjs`：安装版通过 PDF 路径参数启动，确认 PDF 标签激活并渲染
- `node scripts/smoke-installed-extension.mjs`：安装版通过 zip 导入扩展、内容脚本注入真实网页、停用后不再注入
- `node scripts/capture-extension-screenshots.mjs`：生成扩展管理页浅色/深色、扩展弹窗与快捷键页截图
- `node scripts/capture-touch-screenshots.mjs`：启用 CDP 触摸模拟，生成触屏新标签页与 PDF 双指缩放截图

## 结论

功能、构建、安装、便携与自动化测试均通过。当前交付版本可作为 Windows x64 桌面浏览器使用。
