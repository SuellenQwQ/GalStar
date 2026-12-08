# GalStar

**GalStar** 是一款面向 Windows 平台的 Galgame 插件化资源中转下载器与游戏启动器，基于 **Electron + React + TypeScript + SQLite (sql.js)** 构建。

## 核心功能

- **插件化订阅源与聚合搜索**：支持 GSP v1（GalStar Source Protocol）与 Hydra Launcher 兼容 JSON 源，支持远程 URL 与本地文件导入、别名检索、多渠道链接分级（`direct` 直链 / `magnet` 磁力 / `web` 网页网盘）。
- **断点续传下载与自动解压入库**：内置支持 HTTP 302 重定向与 Range 断点续传的下载队列（可选对接 Aria2 JSON-RPC 解锁磁力与高并发），下载完成后自动处理分卷与密码解压（支持常用密码本及弹窗重试）、启发式识别游戏主 `.exe` 并入库。
- **双源元数据刮削**：集成 Bangumi API v0 与 VNDB API v2，自动清理目录噪声词并匹配封面、原名、开发商、发售日、标签与简介，支持封面本地缓存及 NSFW 模糊遮罩。
- **游戏启动器与时长追踪**：封面墙/列表视图、游玩状态管理、集成 **Locale Emulator (`LEProc.exe`)** 日区转区启动、后台进程检测自动记录游玩时长与会话历史。
- **存档扫描与快照备份**：自动探测游戏安装目录及系统用户目录下的存档路径，支持手动/退出游戏自动 ZIP 快照备份，还原前自动创建安全保护快照以防误覆盖。

---

## 下载与使用（便携版）

1. 前往本仓库的 **Releases** 页面下载最新的 `GalStar-x.y.z-win-x64-portable.zip`（构建产物作为 Release 附件发布，不提交进源码仓库）。
2. 将压缩包解压到任意普通目录（建议避开 `C:\Program Files` 等需要管理员权限写入的路径）。
3. 双击目录中的 **`GalStar.exe`** 即可直接运行（无需安装 Node.js 或其他运行时）。

### 系统要求与注意事项

- **运行环境**：Windows 10 / Windows 11 (x64)。
- **SmartScreen 提示**：由于应用尚未使用商业代码签名证书签名，首次启动时 Windows 可能会弹出“Windows 已保护你的电脑”提示，点击 **“更多信息” → “仍要运行”** 即可正常启动。
- **数据与日志位置**：所有游戏库数据、封面缓存、存档快照及日志文件均保存在 `%APPDATA%\galstar`（主进程日志位于 `%APPDATA%\galstar\logs\main.log`）。

---

## 可选外部工具

在软件内 **「系统设置」** 中配置或由系统自动探测：

| 工具 | 用途 | 说明 |
| --- | --- | --- |
| **7-Zip (`7z.exe`)** | 解压 `.rar` / `.partN.rar` 压缩包 | 软件内置 `7za.exe` 开箱支持 `.zip` / `.7z` / `.001` 分卷，但**不支持 RAR**；安装完整版 7-Zip 后可自动识别或手动指定 `7z.exe` |
| **Locale Emulator (`LEProc.exe`)** | 日区转区运行游戏 | 配置路径后，可在单款游戏详情页开启 LE 转区与自定义 Profile GUID |
| **Aria2 (`aria2c --enable-rpc`)** | 磁力链接下载与高速分片 | 在设置中启用 Aria2 RPC（默认 `http://127.0.0.1:6800/jsonrpc`）即可内置接管磁力任务 |

---

## GSP v1 订阅源格式示例

```json
{
  "gsp": 1,
  "name": "示例订阅源",
  "homepage": "https://example.com",
  "description": "GalStar Source Protocol v1 标准格式示例",
  "items": [
    {
      "id": "demo-01",
      "title": "作品中文名",
      "aliases": ["原名", "English Title"],
      "vndbId": "v945",
      "bangumiId": "13",
      "size": "1.2 GB",
      "tags": ["校园", "治愈"],
      "downloads": [
        {
          "type": "direct",
          "label": "直链下载",
          "url": "https://cdn.example.com/game.7z",
          "password": "gal"
        },
        {
          "type": "web",
          "label": "网盘页面",
          "url": "https://pan.example.com/s/xxx",
          "extractCode": "1234",
          "password": "gal"
        }
      ]
    }
  ]
}
```

---

## 从源码构建

环境要求：Node.js 20+、npm、Git。

```powershell
# 1. 安装依赖
npm install

# 若网络环境下 Electron 二进制下载较慢或失败，可使用国内镜像手动拉取：
$env:ELECTRON_MIRROR="https://cdn.npmmirror.com/binaries/electron/"
node node_modules/electron/install.js

# 2. 开发模式运行
npm run dev

# 3. 类型检查与单元测试
npm run typecheck
npm test

# 4. 打包 Windows x64 便携版 zip（产物输出至 dist/）
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm run dist
```

---

## 免责声明

GalStar 本身仅作为本地游戏启动器、下载队列工具与开放订阅源协议的客户端，**不内置任何第三方资源站点（如 TouchGal 等）的爬虫抓取，也不提供绕过登录墙或人机验证的功能**。用户自行导入的订阅源及其链接内容的合法性与版权合规性由用户自行负责。
