<div align="center">

# dsh-freecode-connect

**把 FreeCode 模型原生接入 DeepSeek Harness：桌面中继零登录，或浏览器直连免客户端。**

[![fork](https://img.shields.io/badge/GitHub-AkiraNyx%2Fdsh--freecode--connect-181717?style=flat-square)](https://github.com/AkiraNyx/dsh-freecode-connect)
[![CI](https://github.com/AkiraNyx/dsh-freecode-connect/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AkiraNyx/dsh-freecode-connect/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/AkiraNyx/dsh-freecode-connect?style=flat-square)](LICENSE)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.5-4b5563?style=flat-square)
![platform](https://img.shields.io/badge/platform-Windows-0078d4?style=flat-square)

[功能](#功能) · [安装](#安装) · [使用](#使用) · [浏览器直连模式](#浏览器直连模式免客户端) · [额度预览](#额度预览) · [Helium 代理排障](#helium-需要代理时) · [开发](#开发) · [安全边界](#安全边界)

</div>

---

> **本仓库是 [AkiraNyx](https://github.com/AkiraNyx) 基于 [`Phoeky/dsh-freecode-connect`](https://github.com/Phoeky/dsh-freecode-connect) 3.1.0 的修复 fork（版本 `3.1.1-akira.1`）。** 保留上游 3.1.0 的全部功能（多账号单路由、桌面中继、混合模式补入桌面客户端独有的 Muse Ember、启动客户端），并修复/增强了浏览器登录容错与图片预算字段；详见 [本 fork 的修复](#本-fork-的修复相对上游-310)。上游作者与第三方归属保留不变。

## 简介

`dsh-freecode-connect` 是一个 DeepSeek Harness（DSH）插件，把 FreeCode 当前账号可用的模型注册成 DSH 的原生 `freecode` 提供方，支持两种传输：

1. **本机中继模式（默认）**：复用本机已登录的 FreeCode 桌面客户端自带中继，零配置、零额外登录。
2. **浏览器直连模式（可选）**：用浏览器确认 FreeCode 设备码，插件以 DPoP 直连 FreeCode 的 Anthropic Messages 上游，不需要运行桌面客户端，并能读取账号级今日额度。支持登录多个 FreeCode 账号；DSH 始终只注册一个 `freecode` 路由，每个模型只出现一次，在插件面板选择当前使用哪个账号，各账号的凭据、双额度与退出互不影响。

```text
DSH 对话 / 工具调用
        │  ctx.llm.stream({ provider: "freecode", model: "gemini-helium" })
        ▼
PiAiAdapter（Anthropic Messages，流式 / 工具调用）
        │
        ├─ 中继模式：http://127.0.0.1:<端口>/v1/messages
        │    x-api-key = FreeCode 每次启动生成的临时密钥（仅宿主内存）
        │    → FreeCode 桌面客户端本机中继
        │
        └─ 直连模式：https://api.freecode.sh/api/workspace/inference/v1/messages
             Authorization: DPoP <短期 access token>
             DPoP: 每请求签名的 P-256 proof
             x-freecode-machine-identity / version / installation
             → FreeCode 上游模型
```

> [!NOTE]
> 本项目与 FreeCode、DeepSeek 官方均无隶属关系。直连模式使用 FreeCode 公开 CLI 客户端的非官方逆向设备流，可能受服务条款、设备限制与上游更新影响。请求与内容会经 FreeCode 服务处理，请自行评估账号与数据风险。

## 功能

- **原生 DSH 提供方**：通过 DSH 自带的 `PiAiAdapter` 注册 `freecode` 路由，可在模型选择器、模型设置和子代理中使用。
- **零配置发现**：自动读取 FreeCode 生成的本机配置，发现回环中继地址、临时密钥与模型目录。
- **浏览器直连（免客户端）**：在状态面板点 **浏览器登录**，用浏览器确认 FreeCode 设备码即可启用；登录凭据持久化在 DSH 凭据库，重启或插件重载后自动恢复。
- **多账号单路由**：点击 **添加账号** 可继续登录其他 FreeCode 账号。所有模型只注册在唯一的 `freecode` 提供方下一次，不按账号重复出现；面板中每个可用账号都有 **使用此账号** 按钮，选中的账号提供 `freecode` 路由的模型目录、推理凭据与模型行归属标签。每个账号的 DPoP 密钥、refresh token、工具签名别名与双额度缓存完全隔离，选择会持久化并在重载后恢复。
- **流式与工具调用**：Anthropic Messages 协议，支持 DSH 的流式输出、工具定义与工具调用回合。
- **自动跟随与回退**：中继模式每 2 秒检查配置，下一次请求前也会惰性刷新；FreeCode 重启后端口、密钥或目录变化会自动生效。直连登录期间优先直连，退出直连后自动回退到最后可用的中继。
- **状态与连接测试**：输入框旁的 `FreeCode · 已连接` 标记可打开面板，查看当前模式、账号、模型和额度，并运行一次真实模型调用测试。
- **双额度条预览**：直连模式同时展示账号的 **Gemini Helium 活动额度** 与 **共享每日额度**（含重置时间、Token/消息统计），与 FreeCode 账号面板一致；中继模式只读展示客户端缓存中的 Gemini Helium 活动额度。
- **可读的注册模型 ID 与展示名**：DSH 中注册为 `deepseek-flash-1214`、`muse-ember`、`gemini-helium`，主视图只显示对应展示名；`free`、`gemini-neon` 等 FreeCode 上游别名只在协议边界转换，不再作为注册名出现。
- **实测上下文窗口**：DeepSeek Flash 1214 与 Gemini Helium 经上游逐级探测，有效上下文窗口均为 **1,048,576 tokens**，不再是 FreeCode 目录统一声明的 200K；Muse Ember 未取得直连目录，继续沿用目录声明值。
- **GitHub Star 按钮**：状态面板标题栏提供 **去 GitHub 点 ⭐**，可直接打开项目仓库。
- **普通代理启动脚本**：为需要代理出口的模型提供只作用于 FreeCode 子进程的启动脚本，无需开启 TUN，也不修改全局环境变量。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| DeepSeek Harness | `0.3.0-rc.5`（`engines.dsh: ^0.3.0-rc.5`） |
| FreeCode 桌面客户端 | 中继模式：已安装、已登录并保持运行；直连模式：**不需要** |
| 操作系统 | Windows（当前实测平台；直连机器指纹来自 MIT 参考实现，中继额度缓存读取 Windows 下的 `%APPDATA%`） |
| Node.js | 仅开发/测试需要；DSH 运行时直接复用其内置模块，无第三方运行依赖 |

## 安装

### 从 GitHub fork 安装（推荐）

在 DSH 的 **插件 → 添加插件** 中填入本 fork 的 GitHub 源：

```text
github:AkiraNyx/dsh-freecode-connect
```

也可以通过 DSH 的插件管理工具（`install_bundle`）使用同一个 GitHub 源。DSH 0.3.0 的插件管理器会在安装前检查 GitHub 仓库，并把默认分支（`main`）安装到当前 profile。插件没有第三方运行依赖，不需要构建。

> 上游 npm 包 `dsh-freecode-connect@3.0.0` 与本 fork 不同：它不包含登录容错、完整图片预算字段，也没有 3.1.0 的混合中继功能。要使用本 fork 的修复请使用 GitHub 源。

### 从源码安装

```powershell
git clone https://github.com/AkiraNyx/dsh-freecode-connect.git
cd dsh-freecode-connect
npm test
```

然后在 DSH 的 **插件 → 添加插件** 中选择本目录。

安装后确认：

- 插件列表中出现 `freecode-connect` 且状态为已启用。
- 任意对话输入框右侧出现 `FreeCode · 已连接` 状态标记；可用模型数由当前模式与账号目录决定。

## 使用

**中继模式：**

1. 打开并登录 FreeCode 桌面客户端，保持其运行。
2. 安装并启用本插件。
3. 打开 DSH 对话，在输入框的模型选择器中选择 **FreeCode** 分组下的模型。
4. 正常发送消息即可使用流式回答、工具调用与图片输入。

**直连模式：** 不需要启动 FreeCode 桌面客户端，直接看下一节。

### 浏览器直连模式（免客户端）

1. 点击输入框右侧的 `FreeCode · 已连接` 打开状态面板，在 **直连模式** 区域点击 **浏览器登录**。
2. 面板会显示设备码与 **打开授权页** 链接；在浏览器打开 FreeCode 授权页并确认设备码。插件在后台轮询，确认后自动切换为直连，无需再次点击。
3. 登录成功后，面板会列出该账号、对应提供方路由与状态；额度区按账号分组显示 **Gemini Helium 活动额度** 和 **共享每日额度** 两条进度条，并附带重置时间、Token 与消息统计。
4. 点击 **添加账号** 可再次走浏览器设备流登录另一个 FreeCode 账号。新账号登录后先作为备用保留，不会在 DSH 中产生第二个提供方或重复模型。
5. 在某个已连接账号上点击 **使用此账号**，该账号立即成为唯一 `freecode` 路由当前使用的账号；面板的 **使用中** 标记、模型列表的归属标签与输入框状态标记同步更新。模型选择器中每个模型始终只出现一次。
6. 每个账号右侧的 **退出直连** 需要二次确认，只删除该账号的凭据、DPoP 私钥、工具别名与登录状态，不影响其他账号。退出当前使用账号时会自动切到另一个可用账号；所有直连账号都不可用时，`freecode` 路由才回退到桌面中继。

> 模型列表只展示当前 **使用中** 账号的模型，每行带有该账号的归属标签；点击该行的 **测试** 会通过 `freecode` 路由使用当前选中账号自己的凭据。切换账号会清空旧账号的测试结果。工具调用签名与账号绑定，建议不要在依赖旧账号工具签名的同一回合中途切换。

直连模式的特点：

- **设备流浏览器登录**：使用 `freecode-cli` 公共客户端的 OAuth 设备授权；用户只在自己的浏览器中登录并确认，插件不接触 FreeCode 密码。
- **DPoP 自证**：登录时生成 P-256 私钥，每个上游请求都用它签发一次性 DPoP proof；access token 与这把公钥绑定。
- **令牌轮换**：refresh token 每次刷新都会轮换；插件通过 DSH 凭据服务的独占读改写串行刷新并原子写回，避免并发请求互相作废。
- **设备登记自愈**：遇到 `403 device_verification_required` 时，用同一份机器身份调用会话端点登记设备后重试一次；401 会强制刷新一次 access token。
- **原生推理**：直接调用上游 Anthropic Messages，沿用 DSH 的流式与工具调用；不需要本机中继端口或临时中继密钥。
- **工具签名保真**：FreeCode 的 Gemini 路由把 `thought_signature` 编码在超长的 `freecode_vertex_…` 工具 ID 中，而 pi-ai 回放时会按 Anthropic 限制截断到 64 字符。直连传输层把上游工具 ID 改写为短别名交给 DSH，并在回放 `tool_use` 与 `tool_result` 时恢复完整 ID；映射保存在 DSH 凭据库中，插件重载后仍可继续多轮工具调用。旧版本已截断、无法恢复签名的工具回合会在直连请求中跳过，但保留文本对话与本地会话记录。
- **网络出口**：直连由 DSH 宿主进程发起，继承 DSH 的代理环境；Helium 仍需可用的代理出口。

> [!IMPORTANT]
> 直连目录来自当前账号的 funded-models。实测账号通过浏览器直连只获得 **DeepSeek Flash 1214** 与 **Gemini Helium**；**Muse Ember 1.1** 不在直连目录中，直接请求上游会返回 `403 unsupported_model_route`。当 FreeCode 桌面客户端同时运行且本机中继鉴权通过时，插件会自动切换为 **混合模式**：DeepSeek 与 Helium 走浏览器直连（保留账号额度与多账号切换），而桌面中继独有的 Muse 自动补入 `freecode` 模型列表并单独路由至本机中继。**Muse 仅在 FreeCode 桌面客户端运行时可用。** Windows 下检测到本机已安装客户端且中继未连接时，状态面板提供 **启动客户端** 按钮一键拉起。

### 模型与显示名

DSH 注册目录使用可读的模型 ID 与展示名；FreeCode 上游仍使用自己的内部别名，二者由插件的 API 边界适配器转换：

| DSH 显示名 | DSH 注册模型 ID | FreeCode 上游别名 | 上下文窗口 | 说明 |
| --- | --- | --- | --- | --- |
| DeepSeek Flash 1214 | `deepseek-flash-1214` | `free` | **1,048,576（实测）** | 覆盖 FreeCode 配置里的旧长显示名 |
| Muse Ember 1.1 | `muse-ember` | `muse-ember` | 声明值（未实测） | 注册 ID 与上游别名一致 |
| Gemini Helium | `gemini-helium` | `gemini-neon` | **1,048,576（实测）** | 注册名不再显示 `neon`；可能需要普通代理或 TUN，见下文 |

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

额度卡片的来源随当前模式变化。

### 直连模式：账号用量接口

直连凭据生效时，面板与 FreeCode 官方账号面板一样显示两条独立进度条：

- **Gemini Helium · 活动额度**：来自 `GET /api/workspace/funded-models` 的 `promotion`（或 `astraPromotion`），展示已用/剩余比例、可用状态和重置时间。手动刷新会绕过缓存窗口重新拉取，不再依赖桌面客户端可能过期的 Local Storage 缓存。
- **共享每日额度**：来自 `GET /api/workspace/usage` 的 `today.usedRatio` / `today.resetsAt`，并附带 `totals.tokens` 与 `totals.messages` 累计统计。
- 两条额度都归一化为安全的比例、标签、可用状态与重置时间；状态接口不返回 access token、refresh token 或 DPoP 私钥。

多账号模式下，每个已登录账号分别显示自己的两条进度条、重置时间与 Token/消息统计，不会把不同账号的百分比相加或混用。共享每日额度是账号级汇总，不是逐模型账单；Helium 活动额度与共享每日额度分别展示，不能互相替代。

### 中继模式：客户端活动额度缓存

中继模式没有账号 access token，状态面板的 **额度预览** 只读显示：

- Gemini Helium · 活动额度：已用比例、剩余比例、进度条、可用状态与重置时间。
- 模型列表中的 Gemini Helium 行右侧也会显示剩余额度。
- 预览带有“来自 FreeCode 客户端缓存 · 更新于 HH:mm:ss”的时间标记。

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

中继额度解析只读这条展示缓存，并按 `engine-owner.json` 的当前账号匹配，避免显示旧账号数据。**中继模式不读取、解密或上传** FreeCode 的 `session.json`、`protectedSessionToken`、Cookie 或 DPAPI 数据。

### 为什么中继模式下 DeepSeek 和 Muse 没有额度数字？

FreeCode 的 `promotion` 缓存字段当前只包含 **Gemini Helium 活动额度**。DeepSeek Flash 1214 与 Muse Ember 1.1 的额度属于账号级每日用量，只能通过需要登录态的 FreeCode 账号用量 API 获取；本机中继和 Local Storage 都没有缓存该数据。

因此中继模式不会为这两个模型编造剩余百分比，而是在面板中明确提示：

> 其他模型的额度未在客户端缓存中提供预览。

要查看账号级今日额度与 Token/消息总量，可启用直连模式；它读取的是账号接口，而不是客户端缓存。中继缓存预览可能比 FreeCode 界面稍有延迟。

## 实测上下文窗口与能力标注

FreeCode 桌面运行时 `local/runtime.mjs` 写有统一常量 `FUNDED_MODEL_LIMITS = { context: 2e5, output: 32768 }`，生成的 `opencode.json` 也会把 200,000 写给所有 funded 模型。**这是桌面客户端的统一声明值，不等于上游真实容量。** 本插件对可访问的模型直接用上游返回的 `usage.input_tokens` / `usage.output_tokens` 做了逐级压力探测。

### 2026-12-26 实测结果

| 模型 | 观测到的接受上限 | 观测到的拒绝点 | 采用的 `contextWindow` |
| --- | --- | --- | --- |
| DeepSeek Flash 1214（直连 `free`） | 输入 **1,048,569** + 输出 **7** = **1,048,576** tokens | 输入 1,048,576 时返回 `413 model_gateway_request_too_large` | **1,048,576** |
| Gemini Helium（直连 `gemini-neon`） | 输入 **1,048,566** + 输出 **2** 仍成功 | 输入 1,048,586 时上游拒绝（`400 model_gateway_rejected_request`） | **1,048,576** |
| Muse Ember 1.1（`muse-ember`） | 未实测：直连目录不授予该模型，最终探测时桌面中继未提供可用端口 | — | 沿用目录声明值（通常 200,000） |

探测方法：使用非流式 Anthropic Messages 请求，发送由重复单词组成的确定性填充文本，先校准每 1,000 个填充词对应的 `usage.input_tokens`，再从 100K 逐级提升到边界附近；每次记录 HTTP 状态、上游错误码、实际输入/输出 Token 数。DeepSeek 在 1,048,569 输入时只剩 7 个 Token 余量并恰好输出 7 个，继续加长立即被拒，因此总预算为 1,048,576（1 Mi）。Gemini 在同一 1 Mi 附近出现接受/拒绝分界，取相同的 1,048,576。

### 面板如何标注

- DeepSeek Flash 1214 与 Gemini Helium 的上下文显示为 **“实测上下文 1,048,576”**，DSH 会按这个窗口规划上下文与压缩时机。
- Muse Ember 仍显示 **“声明上下文”**，因为本轮没有取得可验证的上游数据，不把其他模型的结果套用到它身上。
- 最大输出仍保守使用 **32,768** 的声明/配置值；实测只确认了参数可被接受，没有生成 32K 或更长正文来证明实际最大生成长度。图片能力同样来自 FreeCode 目录的 `capabilities.input` 声明。
- 这些数值是 FreeCode 网关在实测日期的有效限制，未来可能随上游模型或网关策略变化。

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

- **中继地址限制**：只接受回环地址（`127.0.0.1`、`localhost`、`::1`）且路径为 `/v1` 的中继配置；被篡改的配置不能把中继密钥转发到网络主机。
- **中继密钥**：只存在于宿主内存和 FreeCode 自己的配置文件中；本插件不写入 DSH 凭据库、不写入插件配置、不写日志，也不通过 `/api/freecode/*` 返回。
- **直连凭据**：主账号保存在 DSH 本机凭据库的 `dsh-freecode-connect/direct`，后续账号各自保存在 `dsh-freecode-connect/direct-account-<id>`（符合 DSH 的 `<scope>/<id>` 单斜杠地址规则）；每个账号的 access token、轮换 refresh token、DPoP 私钥、账号显示名与安装号彼此独立。工具签名别名表也按账号分开保存，当前选择保存在 `dsh-freecode-connect/direct-selected-account`。插件设置、日志、状态接口与浏览器 UI 都不包含这些秘密；单独退出账号只删除该账号的记录。
- **直连目标固定**：授权只发往 `https://auth.freecode.sh`，目录、用量与推理只发往 `https://api.freecode.sh`；不会根据浏览器输入或中继配置改变目标主机。推理请求由宿主 `fetch` 发出，浏览器不接触 access token 或 DPoP proof。
- **直连状态最小化**：`/api/freecode/status` 返回每个账号的显示名/邮箱、是否为当前使用账号、归一化活动额度与共享每日额度、Token/消息总量、模型元数据与错误码；`/auth/start`、`/auth/poll`、`/auth/cancel`、`/auth/logout`、`/auth/select` 只接受目标账号 id 并返回设备码、授权链接、有效期、选择或登录状态，不返回 token 或私钥。
- **中继探针不计费**：`GET /v1/models` 对有效中继密钥返回 `405`，对缺失/过期密钥返回 `401`；插件据此验证端口与鉴权，不发起推理。
- **浏览器同源接口**：浏览器只访问同源的 `/api/freecode/*`，由 DSH 的 `connection.fetch` 路由负责准入。可用的管理路由为状态、测试、开始/轮询/取消浏览器登录、选择使用账号、退出直连、启动本机桌面客户端。
- **桌面客户端启动限制**：`POST /api/freecode/desktop/launch` 忽略请求体和任何参数，只允许在 Windows 下探测并启动标准安装路径 `%LOCALAPPDATA%\Programs\freecode\freecode.exe`；启动前通过 `tasklist` 检查进程是否已在运行，不强杀已有进程。若宿主已配置 `HTTP(S)_PROXY`/`ALL_PROXY`，会为子进程附带 `NODE_USE_ENV_PROXY=1` 并清除 `ELECTRON_RUN_AS_NODE`。
- **中继额度只读**：中继额度预览只读 FreeCode 渲染进程的 Local Storage 展示缓存；只有直连模式使用插件自己通过设备流取得的账号凭据。

## 已知限制

- **中继模式依赖桌面客户端**：中继模式接入客户端自带的本机中继，客户端关闭后请求会失败。可启用浏览器直连模式脱离客户端。
- **直连模式是非官方逆向能力**：依赖 FreeCode 公开 CLI 客户端的设备流、DPoP、机器身份头与当前 `0.1.0-rc.2037` 版本契约；FreeCode 更新协议或客户端版本后可能失效，并可能带来账号或服务条款风险。
- **各账号目录可能不同**：实测账号直连目录曾只列出 DeepSeek 与 Helium，Muse 不在 funded-models 中且上游以 `unsupported_model_route` 拒绝。`freecode` 路由只展示当前选中账号实际获得的模型；切换账号后目录随之替换，不会把多个账号的同名模型重复注册。
- **账号选择是全局的**：页面一次选择一个当前使用账号，所有经 `freecode` 路由的请求都使用该账号的凭据；不提供自动轮询、自动故障转移或按模型分流。
- **直连共享每日额度是账号级汇总**：`today.usedRatio` 与 Token/消息总量来自 `/api/workspace/usage`，不是逐模型账单；Helium 活动额度单独来自 funded-models 的 promotion 字段。
- **跟随 FreeCode 的目录**：模型名称、可用性、额度与声明能力由 FreeCode 决定；不同账号看到的模型可能不同。
- **中继额度预览不完整**：中继模式只展示客户端缓存中已有的 Gemini Helium 活动额度；账号级每日用量需要直连模式。
- **上下文与能力边界**：DeepSeek Flash 1214、Gemini Helium 的 1,048,576 上下文为实测有效值；Muse Ember 上下文、所有模型的最大输出长度与图片输入仍是目录声明值，未经逐项生成基准测试。
- **不提供可选思考档位**：上游可能在工具调用时返回 `redacted_thinking` 块，但本机中继没有提供稳定的思考档位契约，因此插件不向 DSH 声明可调推理等级。
- **依赖上游格式与版本**：适配 FreeCode `0.1.0-rc.2037` 的 OAuth/DPoP/推理头、桌面 `opencode.json` 与渲染进程 Local Storage 格式。若 FreeCode 更新后改变格式或拒绝旧版本，状态面板会给出错误码，需要更新插件。
- **内容与条款风险**：请求会发送给 FreeCode 及其上游，免费额度、服务条款和数据处理方式由 FreeCode 决定。不要向不信任的免费服务发送私有代码、公司仓库或密钥。

## 本 fork 的修复（相对上游 3.1.0）

- **设备码申请自动重试**：`startLogin()` 对设备码请求最多尝试 3 次，每次 8 秒超时并短暂退避，避免 FreeCode 认证端点瞬时连接超时直接让“浏览器登录”失败。
- **轮询网络容错**：`pollLogin()` 遇到网络错误、超时、HTTP 429/5xx 时保持设备码待确认状态，前端继续自动轮询；只有真正的 OAuth 拒绝/设备码过期等错误才终止登录。桌面宿主到 `auth.freecode.sh` 的连接偶尔会 `UND_ERR_CONNECT_TIMEOUT`，这个修复让浏览器确认不再被单次坏轮询丢弃。
- **token 先持久化**：设备码换到 token 后，即使随后的 `get-session` 账号信息查询瞬时失败，也先保存 access token / refresh token / DPoP 密钥；账号显示名缺失不影响登录成功。
- **完整图片预算字段**：新增 `lib/image-budgets.js`，显式提供 DSH 0.3.0 的 `PiAiAdapter` 直接读取的 `maxRequestImages: 20`、`imageOffloadCountQuantum: 5`、`requestImageBudgetCount: 20`、`maxImageBytes: 1_048_576` 等字段。
- **保留上游 3.1.0 功能**：单 `freecode` 路由与多账号选择、桌面中继、混合模式（桌面客户端可用时将其独有的 Muse Ember 等模型补入列表）、**启动客户端** 按钮、Windows 桌面启动器。
- **测试**：52 项（上游 47 + 3 项登录容错 + 2 项图片预算），全部通过。

## 开发

```powershell
npm test          # 52 项单元与清单测试，纯 Node，不需要启动 DSH
npm run check     # 全部语法检查 + 测试
npm pack --dry-run
```

测试覆盖：

- FreeCode 配置解析、回环安全校验、密钥脱敏、目录签名与模型描述符。
- 公开模型 ID 与 FreeCode 上游别名的双向映射、旧会话别名兼容。
- 无计费中继探针（有效密钥 405、错误密钥 401、离线）。
- 中继生命周期：注册、密钥轮换、配置失效回退、目录更新通知失败后的重新注册。
- 双模式生命周期：直连优先、无中继配置也可注册、目录变更通知、退出直连回退最后可用中继。
- 直连认证：设备流登录与轮询、DPoP proof 校验、凭据秘密不进入状态接口、并发请求只刷新一次轮换 refresh token、退出清除凭据；本 fork 额外覆盖设备码申请重试、瞬时轮询失败保留待确认状态，以及 `get-session` 瞬时失败时仍持久化 token。
- 直连工具签名：长 vertex ID 的 SSE 别名改写、`tool_use`/`tool_result` 双向恢复、映射跨重载持久化、旧会话截断工具回合的兼容清理。
- 多账号：两个独立账号的设备流登录、不同 DPoP 密钥/token/目录/双额度、持久化选择与重载恢复、单账号退出不影响其他账号、旧版非法凭据键自动迁移，以及只注册一个 `freecode` 路由并切换其背后账号。
- 混合路由：选中账号的直连目录优先、仅中继独有模型去重补入、按模型 `baseUrl` 分流、中继上线/重启/断开时自动更新同一 `freecode` 路由。
- 桌面客户端启动器：固定安装路径、缺失/不支持平台/已在运行/启动失败分支，以及代理环境和 `ELECTRON_RUN_AS_NODE` 清理。
- 直连目录与用量归一化：可读模型 ID/展示名、只保留安全额度字段。
- 额度缓存解析：LevelDB 日志中的完整 JSON 提取、当前账号匹配、已用/剩余比例与重置时间。
- 插件清单、双语元数据、原创 SVG 图标、客户端主题 token 与中英文案键集合。

### 目录结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | 宿主插件：注册 `freecode` 提供方，编排中继/直连配置、状态、测试与浏览器登录路由 |
| `lib/freecode.js` | 配置读取、回环校验、模型目录与显示名覆盖、鉴权探针、诊断脱敏 |
| `lib/provider-runtime.js` | 双模式提供方状态机：直连优先、中继回退、目录更新通知与注册恢复 |
| `lib/direct-auth.js` | 浏览器设备流、DPoP 请求头、凭据轮换、账号目录/用量同步与直连 `fetch` |
| `lib/image-budgets.js` | **本 fork 新增**：DSH 0.3.0 的 FreeCode profile 图片预算常量与回归测试目标 |
| `lib/direct-pool.js` | 多账号协调：独立凭据记录、登录/轮询/退出、当前使用账号选择与持久化、旧键迁移、每账号状态与额度 |
| `lib/multi-provider-runtime.js` | 单 `freecode` 路由生命周期：只注册当前使用账号的目录与凭据，切换账号只替换同一路由配置；本机中继可用时把其独有模型补入混合模式，无直连账号时回退中继 |
| `lib/desktop-launcher.js` | 仅 Windows 的固定路径 FreeCode 桌面客户端探测与启动，不接收调用方路径或参数 |
| `lib/vendor/freecode2api/` | 从 MIT 参考实现适配的 DPoP、设备流与机器指纹工具，附原许可证与 NOTICE |
| `lib/relay-manager.js` | 中继快照、提供方注册与更新失败恢复的状态机 |
| `lib/quota.js` | 只读解析 FreeCode 客户端 Local Storage 中的活动额度缓存 |
| `client.js` | 输入框右侧状态标记、双模式状态面板、浏览器登录/轮询/退出与额度卡片（React 由 DSH 页面提供） |
| `cordis.patch.yml` | 插件包挂载行 |
| `locale/`、`icon.svg` | 插件管理器的中英文元数据与原创图标 |
| `tools/start-freecode-with-proxy.cmd` | 仅对 FreeCode 子进程启用普通 HTTP 代理的启动脚本 |
| `test/` | 单元测试与清单检查 |

## 参考项目

本插件不隶属于 FreeCode、DeepSeek 或下列项目：

- [c1660181647-hash/freecode2api](https://github.com/c1660181647-hash/freecode2api)：把 `freecode.sh` 转成 OpenAI 兼容接口的 Python Cookie + WebSocket 网关。
- [2951461586/FreeCode2API](https://github.com/2951461586/FreeCode2API)：逆向 FreeCode 设备登录与上游 Anthropic 推理接口的 Go 网关。其 `magpie-plugin` 子目录采用 MIT 许可；本插件的直连模式**包含并改编了其中 `dpop.mjs`、`identity.mjs`、`deviceflow.mjs`、`constants.mjs`**，原许可证与归属见 [`lib/vendor/freecode2api/LICENSE`](lib/vendor/freecode2api/LICENSE) 和 [`NOTICE.md`](lib/vendor/freecode2api/NOTICE.md)。

本插件的直连模式支持**多个独立账号**，但每个账号只使用自己的正常浏览器授权、独立 DPoP 密钥与独立刷新令牌；不包含设备盐轮换、伪造多台设备或规避设备限流的功能。默认中继模式仍复用已登录桌面客户端的本机中继。

## License

[MIT](LICENSE) © PhoeKy；fork 修改部分 © AkiraNyx
