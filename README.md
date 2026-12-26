<div align="center">

# dsh-freecode-connect

**把已登录的 FreeCode 桌面客户端模型，原生接入 DeepSeek Harness。**

[![npm version](https://img.shields.io/npm/v/dsh-freecode-connect?style=flat-square&color=0b7f8c)](https://www.npmjs.com/package/dsh-freecode-connect)
[![CI](https://github.com/Phoeky/dsh-freecode-connect/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Phoeky/dsh-freecode-connect/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/Phoeky/dsh-freecode-connect?style=flat-square)](LICENSE)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.5-4b5563?style=flat-square)
![platform](https://img.shields.io/badge/platform-Windows-0078d4?style=flat-square)

[功能](#功能) · [安装](#安装) · [使用](#使用) · [额度预览](#额度预览) · [Helium 代理排障](#helium-需要代理时) · [开发](#开发) · [安全边界](#安全边界)

</div>

---

## 简介

`dsh-freecode-connect` 是一个 DeepSeek Harness（DSH）插件。它复用本机已登录的 **FreeCode 桌面客户端**自带的本机中继，把 FreeCode 当前账号可用的模型注册成 DSH 的原生 `freecode` 提供方，无需在 DSH 中再次登录或填写 API Key。

```text
DSH 对话 / 工具调用
        │  ctx.llm.stream({ provider: "freecode", model: "gemini-helium" })
        ▼
PiAiAdapter（Anthropic Messages，流式）
        │  http://127.0.0.1:<端口>/v1/messages
        │  x-api-key = FreeCode 每次启动生成的临时中继密钥（仅宿主内存）
        ▼
FreeCode 桌面客户端的本机中继
        │  登录态、DPoP、设备指纹、额度与会话由客户端自己维护
        ▼
FreeCode 上游模型
```

> [!NOTE]
> 本项目与 FreeCode、DeepSeek 官方均无隶属关系。请求与内容会经 FreeCode 服务处理，请遵守其条款并自行评估数据风险。

## 功能

- **原生 DSH 提供方**：通过 DSH 自带的 `PiAiAdapter` 注册 `freecode` 路由，可在模型选择器、模型设置和子代理中使用。
- **零配置发现**：自动读取 FreeCode 生成的本机配置，发现回环中继地址、临时密钥与模型目录。
- **流式与工具调用**：Anthropic Messages 协议，支持 DSH 的流式输出、工具定义与工具调用回合。
- **自动跟随重启**：每 2 秒检查配置，下一次请求前也会惰性刷新。FreeCode 重启后端口、密钥或目录变化会自动生效，无需重启 DSH。
- **状态与连接测试**：输入框旁的 `FreeCode · 已连接` 标记可打开面板，查看中继、模型和额度，并运行一次真实模型调用测试。
- **额度预览**：只读展示 FreeCode 客户端本地缓存中的 Gemini Helium 活动额度（已用、剩余、可用状态、重置时间）。
- **可读的注册模型 ID 与展示名**：DSH 中注册为 `deepseek-flash-1214`、`muse-ember`、`gemini-helium`，主视图只显示对应展示名；`free`、`gemini-neon` 等 FreeCode 上游别名只在协议边界转换，不再作为注册名出现。
- **普通代理启动脚本**：为需要代理出口的模型提供只作用于 FreeCode 子进程的启动脚本，无需开启 TUN，也不修改全局环境变量。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| DeepSeek Harness | `0.3.0-rc.5`（`engines.dsh: ^0.3.0-rc.5`） |
| FreeCode 桌面客户端 | 已安装、已登录并保持运行；当前适配 `0.1.0-rc.2037` / native `1.0.34.76` |
| 操作系统 | Windows（当前实现读取 `%APPDATA%` 下的 FreeCode 渲染进程缓存） |
| Node.js | 仅开发/测试需要；DSH 运行时直接复用其内置模块，无第三方运行依赖 |

## 安装

### 从 npm 安装（推荐）

在 DSH 的 **插件 → 添加插件** 中安装：

```text
dsh-freecode-connect
```

也可以使用 DSH 的插件管理工具安装 npm 包，或手动安装到当前 profile：

```powershell
# 仅在需要手动管理 profile 时使用；推荐优先使用 DSH 插件管理器
pnpm --dir "$env:DSH_PROFILE_DIR" add dsh-freecode-connect
```

### 从源码安装

```powershell
git clone https://github.com/Phoeky/dsh-freecode-connect.git
cd dsh-freecode-connect
npm test
```

然后在 DSH 的 **插件 → 添加插件** 中选择本目录。插件没有第三方运行依赖，不需要构建。

安装后确认：

- 插件列表中出现 `freecode-connect` 且状态为已启用。
- 任意对话输入框右侧出现 `FreeCode · 已连接 (3)` 状态标记。

## 使用

1. 打开并登录 FreeCode 桌面客户端，保持其运行。
2. 安装并启用本插件。
3. 打开 DSH 对话，在输入框的模型选择器中选择 **FreeCode** 分组下的模型。
4. 正常发送消息即可使用流式回答、工具调用与图片输入。

### 模型与显示名

DSH 注册目录使用可读的模型 ID 与展示名；FreeCode 上游仍使用自己的内部别名，二者由插件的 API 边界适配器转换：

| DSH 显示名 | DSH 注册模型 ID | FreeCode 上游别名 | 说明 |
| --- | --- | --- | --- |
| DeepSeek Flash 1214 | `deepseek-flash-1214` | `free` | 覆盖 FreeCode 配置里的旧长显示名 |
| Muse Ember 1.1 | `muse-ember` | `muse-ember` | 注册 ID 与上游别名一致 |
| Gemini Helium | `gemini-helium` | `gemini-neon` | 注册名不再显示 `neon`；可能需要普通代理或 TUN，见下文 |

> 上游别名只在请求发送前映射，不出现在 DSH 的模型目录、选择结果或错误消息中。升级到 1.3.0 后，**旧会话里保存的 `free` / `gemini-neon` 需要在 FreeCode 分组中重新选择一次模型**；模型目录不再列出旧别名，DSH 会把旧选择显示为“请选择模型”。适配器层仍保留旧 ID 的兼容映射，便于直接调用；新选择会保存为可读 ID。模型是否出现在目录中由 FreeCode 决定，可能随账号、地区和活动变化。

### 状态标记

点击输入框右侧的 `FreeCode · 已连接` 可打开状态面板。状态含义：

| 标记 | 含义 |
| --- | --- |
| `已连接` | 配置读取成功、提供方已注册，且本机中继接受当前临时密钥 |
| `未连接` | 之前已成功注册，但中继当前不可达或拒绝鉴权；打开 FreeCode 后会自动恢复 |
| `等待客户端` | 尚未发现 FreeCode 的本机中继配置 |
| `配置异常` | 当前配置读取或校验失败；对话框显示中文说明和错误码 |
| `鉴权失败` | 中继端口可达，但临时密钥未通过校验；FreeCode 重启后会自动重新发现 |
| `模型未注册` / `状态不可用` | 提供方路由注册失败，或 DSH 插件状态接口暂时不可用 |

面板中的 **刷新状态** 会重新读取配置与额度缓存；**测试连接** 会经 DSH 的 LLM 服务向首个模型发送一条极短消息（约 512 输出 token 上限），会消耗少量 FreeCode 额度。

## 额度预览

状态面板的 **额度预览** 区域会显示：

- Gemini Helium · 活动额度：已用比例、剩余比例、进度条、可用状态与重置时间。
- 模型列表中的 Gemini Helium 行右侧也会显示剩余额度。
- 预览带有“来自 FreeCode 客户端缓存 · 更新于 HH:mm:ss”的时间标记。

### 数据来源

FreeCode 没有在本机中继上暴露账号用量 API。桌面渲染进程会把最新的 `funded-models` 目录写入 Chromium Local Storage：

```text
%APPDATA%\freecode-desktop\Local Storage\leveldb\
```

其中的 `freecode:desktop-funded-models:<当前账号>` 记录包含：

```json
{
  "models": [
    { "id": "free", "label": "DeepSeek 4.1 Flash 12-14" },
    { "id": "muse-ember", "label": "Muse Ember 1.1" },
    { "id": "gemini-neon", "label": "Gemini Helium" }
  ],
  "defaultModel": "muse-ember",
  "promotion": {
    "model": "gemini-neon",
    "label": "Gemini Helium",
    "usedRatio": 0.01143385,
    "available": true,
    "resetsAt": "2027-01-02T01:43:46.592Z"
  }
}
```

插件只读解析这条展示缓存，并按 `engine-owner.json` 的当前账号匹配，避免显示旧账号数据。**不读取、解密或上传** FreeCode 的 `session.json`、`protectedSessionToken`、Cookie、DPAPI 数据或上游登录凭据。

### 为什么 DeepSeek 和 Muse 没有额度数字？

FreeCode 的 `promotion` 缓存字段当前只包含 **Gemini Helium 活动额度**。DeepSeek Flash 1214 与 Muse Ember 1.1 的额度属于账号级每日用量，只能通过需要登录态的 FreeCode 账号用量 API 获取；本机中继和 Local Storage 都没有缓存该数据。

因此插件不会为这两个模型编造剩余百分比，而是在面板中明确提示：

> 其他模型的额度未在客户端缓存中提供预览。

如果 FreeCode 后续把账号用量写入本地缓存，本插件可以在 `lib/quota.js` 中增加解析；在当前版本中，账号级额度仍需在 FreeCode 客户端内查看。预览来自客户端缓存，可能比 FreeCode 界面稍有延迟。

## 模型能力标注与 200K 上下文

面板中显示的上下文、最大输出与图片能力都标注为 **“声明”**，因为它们来自 FreeCode 客户端目录，而不是插件逐模型实测的结果。

FreeCode 桌面运行时 `local/runtime.mjs` 中写有统一常量：

```js
var FUNDED_MODEL_LIMITS = Object.freeze({ context: 2e5, output: 32768 });
```

所有 funded 模型生成配置时都复用这份限制。因此：

- **200,000 上下文 / 32,768 输出** 是 FreeCode 客户端声明并用于其上下文管理的有效上限，DSH 也会按这个窗口规划上下文。
- 它不是本插件测得的模型原生上限；上游模型真实最大上下文可能更大或更小，FreeCode 也未来可能调整该常量。
- **“声明支持图片”** 同样来自 FreeCode 统一生成的 `capabilities.input: ["text", "image"]`，不代表每个模型、每种输入都经过本插件逐项验证。

插件的做法是：仍然按 FreeCode 声明值注册模型，确保 DSH 与客户端行为一致；同时在界面上明确写出“声明”并加注说明，不把声明值伪装成实测值。

## Helium 需要代理时

如果 FreeCode 客户端本身也必须开启 TUN 才能使用 Gemini Helium，通常是 FreeCode 主进程没有走普通系统代理：

- FreeCode 内嵌 Node 24，它的 `fetch` 默认**不读取** `HTTP_PROXY` / `HTTPS_PROXY`，除非进程环境设置了 `NODE_USE_ENV_PROXY=1`。
- 仅开普通代理时，DeepSeek 等可直连的模型可能正常，但 Helium 等需要代理出口的模型会失败；上游可能返回 `403 unsupported_model_route` 或 `model_gateway_region_unavailable`。
- 已运行进程的环境变量无法可靠修改，因此需要让 FreeCode 带该变量重新启动一次。

仓库提供了只对 FreeCode 子进程生效的启动脚本 [tools/start-freecode-with-proxy.cmd](tools/start-freecode-with-proxy.cmd)，它不会修改系统环境，也不会强制关闭 FreeCode。

1. 在 FreeCode 托盘中**完全退出**客户端，确认任务管理器里没有 `freecode.exe`。
2. 运行：

   ```powershell
   .\tools\start-freecode-with-proxy.cmd
   ```

   脚本优先使用当前用户的 `HTTPS_PROXY` / `HTTP_PROXY`，没有时回退到 `http://127.0.0.1:7897`。也可以显式指定：

   ```powershell
   .\tools\start-freecode-with-proxy.cmd http://127.0.0.1:7897
   ```

3. 脚本会为 FreeCode 设置 `NODE_USE_ENV_PROXY=1`、`HTTP_PROXY`、`HTTPS_PROXY`、`ALL_PROXY` 和 `NO_PROXY`，清除继承的 `ELECTRON_RUN_AS_NODE`，然后正常启动客户端。若 FreeCode 已在运行，脚本只提示先退出，不会结束进程。
4. 等 DSH 状态标记自动恢复为 `已连接`，在新对话中选择 FreeCode 的 Gemini Helium 测试。FreeCode 重启后端口和密钥会变化，插件会自动跟随。

> 此方式要求代理本身能访问 FreeCode 的模型网关；若代理节点所在地区仍不可用，需要更换节点或继续使用 TUN。以后需要 Helium 时都应使用该脚本启动；直接点原快捷方式不会带上该环境变量。

## 安全边界

- 只接受回环地址（`127.0.0.1`、`localhost`、`::1`）且路径为 `/v1` 的中继配置；被篡改的配置不能把密钥转发到网络主机。
- 中继密钥只存在于宿主内存和 FreeCode 自己的配置文件中；本插件不写入 DSH 凭据库、不写入插件配置、不写日志，也不通过 `/api/freecode/*` 返回。
- 状态接口只返回中继来源、模型元数据、额度展示缓存与连接结果；诊断文本返回前会移除中继密钥。
- 连通性探针使用 `GET /v1/models`：FreeCode 中继对有效密钥返回 `405`，对缺失/过期密钥返回 `401`。插件据此验证“端口可达且密钥被接受”，不会发起推理或消耗额度。
- 浏览器端只访问同源的 `/api/freecode/status` 与 `/api/freecode/test`，由 DSH 的 `connection.fetch` 路由负责准入。
- 额度预览只读 FreeCode 渲染进程的 Local Storage 展示缓存，不处理登录令牌。

## 已知限制

- **依赖 FreeCode 桌面客户端运行**：插件接入客户端自带的本机中继，不直接模拟上游登录，也不绕过客户端。客户端关闭后请求会失败，状态标记会显示未连接。
- **跟随 FreeCode 的目录**：模型名称、可用性、额度与声明能力由 FreeCode 决定；不同账号看到的模型可能不同。
- **额度预览不完整**：当前只展示客户端缓存中已有的 Gemini Helium 活动额度；DeepSeek 与 Muse 的账号级额度没有可用的本地数据源。
- **能力值是声明值**：200K 上下文 / 32K 输出与图片输入来自 FreeCode 统一生成的目录，不是本插件的逐模型基准测试。
- **不提供可选思考档位**：上游可能在工具调用时返回 `redacted_thinking` 块，但本机中继没有提供稳定的思考档位契约，因此插件不向 DSH 声明可调推理等级。
- **依赖客户端格式**：适配 FreeCode 桌面版 `0.1.0-rc.2037` 的 `opencode.json` 与渲染进程 Local Storage 格式。若 FreeCode 更新后改变格式，状态面板会给出错误码，需要更新插件。
- **内容与条款风险**：请求会发送给 FreeCode 及其上游，免费额度、服务条款和数据处理方式由 FreeCode 决定。不要向不信任的免费服务发送私有代码、公司仓库或密钥。

## 开发

```powershell
npm test          # 28 项单元与清单测试，纯 Node，不需要启动 DSH
npm run check     # 全部语法检查 + 测试
npm pack --dry-run
```

测试覆盖：

- FreeCode 配置解析、回环安全校验、密钥脱敏、目录签名与模型描述符。
- 公开模型 ID 与 FreeCode 上游别名的双向映射、旧会话别名兼容。
- 无计费中继探针（有效密钥 405、错误密钥 401、离线）。
- 中继生命周期：注册、密钥轮换、配置失效回退、目录更新通知失败后的重新注册。
- 额度缓存解析：LevelDB 日志中的完整 JSON 提取、当前账号匹配、已用/剩余比例与重置时间。
- 插件清单、双语元数据、原创 SVG 图标、客户端主题 token 与中英文案键集合。

### 目录结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | 宿主插件：发现中继、注册 `freecode` 提供方、状态与测试路由 |
| `lib/freecode.js` | 配置读取、回环校验、模型目录与显示名覆盖、鉴权探针、诊断脱敏 |
| `lib/relay-manager.js` | 中继快照、提供方注册与更新失败恢复的状态机 |
| `lib/quota.js` | 只读解析 FreeCode 客户端 Local Storage 中的活动额度缓存 |
| `client.js` | 输入框右侧状态标记与状态面板（React 由 DSH 页面提供） |
| `cordis.patch.yml` | 插件包挂载行 |
| `locale/`、`icon.svg` | 插件管理器的中英文元数据与原创图标 |
| `tools/start-freecode-with-proxy.cmd` | 仅对 FreeCode 子进程启用普通 HTTP 代理的启动脚本 |
| `test/` | 单元测试与清单检查 |

## 参考项目

本插件是独立实现，不包含下列项目的代码，也不隶属于 FreeCode 或 DeepSeek：

- [c1660181647-hash/freecode2api](https://github.com/c1660181647-hash/freecode2api)：把 `freecode.sh` 转成 OpenAI 兼容接口的 Python Cookie + WebSocket 网关。
- [2951461586/FreeCode2API](https://github.com/2951461586/FreeCode2API)：逆向 FreeCode 桌面端设备登录与上游 Anthropic 推理接口的 Go 网关，其协议说明有助于理解 FreeCode 客户端的工作方式。

与上述项目直接模拟上游不同，本插件复用已登录桌面客户端的本机中继，因此不处理 OAuth、DPoP 或设备指纹，也不支持脱离桌面客户端的多账号池。

## License

[MIT](LICENSE) © PhoeKy
