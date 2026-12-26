/**
 * FreeCode Connect — browser half.
 *
 * Adds a compact status chip beside the composer. Its dialog shows the local
 * relay state and discovered models, and can run a real model round trip
 * through DSH's LLM service. The browser never receives the relay key.
 */
window.__ModuleLoader__.load({
  id: 'dsh-freecode-connect',
  factory(require) {
    const { createElement: h, Fragment, useEffect, useId, useRef, useState } = require('react');

    const LOCALE_NS = 'dsh-freecode-connect';
    const GITHUB_REPO_URL = 'https://github.com/Phoeky/dsh-freecode-connect';

    const zh = {
      brand: 'FreeCode',
      dialogTitle: 'FreeCode Connect',
      dialogSubtitle: '本机中继 · 免费模型',
      directSubtitle: '浏览器直连 · 免客户端',
      directHeading: '直连模式',
      directSignedOutTitle: '免客户端直连',
      directSignedOutHint: '使用浏览器登录 FreeCode，无需启动桌面客户端。登录凭据仅保存在 DSH 本机凭据库。',
      directLogin: '浏览器登录',
      directStarting: '正在生成设备码…',
      directPendingTitle: '等待浏览器确认',
      directPendingHint: '在浏览器打开 FreeCode 授权页，并确认下面的设备码。',
      directOpen: '打开授权页',
      directCode: '设备码',
      directExpires: '有效期至 ',
      directPolling: '等待确认中…',
      directCancel: '取消登录',
      directSignedInTitle: '浏览器直连已登录',
      directSignedInHint: '推理与用量直接来自 FreeCode 账号，不依赖桌面客户端。',
      directAccount: '账号',
      directLogout: '退出直连',
      directLoggingOut: '正在退出…',
      directExpiredTitle: '直连登录已过期',
      directExpiredHint: '刷新凭据失败，请重新用浏览器登录。',
      directErrorTitle: '直连请求失败',
      directErrorHint: '请检查代理网络后重试；如果凭据已失效，请重新登录。',
      directLoginFailed: '浏览器登录失败：',
      directLogoutFailed: '退出直连失败：',
      directCodeExpired: '设备码已过期，请重新获取。',
      directPrivacyNote: '访问令牌、刷新令牌和 DPoP 私钥只保存在 DSH 本机凭据库，不发送到浏览器界面或写入插件配置。',
      directUsageSource: '来自 FreeCode 账号用量接口',
      directUsageToday: '今日额度',
      directUsageReset: '重置时间 ',
      directUsageTokens: 'Token',
      directUsageMessages: '消息',
      directUsageUnavailable: '账号用量暂时无法读取，稍后会自动重试。',
      directUsageNote: '今日额度与 Token/消息统计来自 FreeCode 账号接口，覆盖每日免费模型额度；Helium 活动额度可能另有规则。',
      directReadyTitle: '浏览器直连已连接',
      directReadyHint: 'DSH 正在通过浏览器登录的 FreeCode 账号直接访问模型，不需要 FreeCode 桌面客户端。',
      directRegistrationTitle: '直连已登录，但模型提供方未能注册',
      close: '关闭',
      checking: '检测中',
      connected: '已连接',
      offline: '未连接',
      waiting: '等待客户端',
      notReady: '模型未注册',
      unavailable: '状态不可用',
      configError: '配置异常',
      authError: '鉴权失败',
      refresh: '刷新状态',
      refreshing: '正在刷新…',
      starOnGithub: '去 GitHub 点 ⭐',
      test: '测试连接',
      testing: '正在测试…',
      statusHeading: '连接状态',
      connectedTitle: '桌面客户端中继已连接',
      offlineTitle: '未连接到 FreeCode 桌面客户端',
      waitingTitle: '尚未发现 FreeCode 桌面客户端',
      registrationTitle: '中继可用，但模型提供方未能注册',
      statusUnavailableTitle: '无法读取 FreeCode 状态',
      configErrorTitle: 'FreeCode 本机配置需要处理',
      authErrorTitle: 'FreeCode 中继拒绝了当前密钥',
      connectedHint: 'DSH 已通过本机 FreeCode 中继接入免费模型。',
      offlineHint: '请先打开 FreeCode 桌面客户端并保持登录。插件会自动重新发现中继，无需重启 DSH。',
      waitingHint: '请打开已登录的 FreeCode 桌面客户端。检测到本机中继后，模型会自动出现在 DSH 的模型选择器中。',
      registrationHint: '请查看插件日志或 DSH 的模型设置，确认没有其他提供方占用 freecode 路由。',
      statusUnavailableHint: 'DSH 插件接口暂时不可用。请稍后重试；如果持续出现，请检查插件是否仍在运行。',
      configNotFound: '未找到 FreeCode 本机中继配置。请打开并登录 FreeCode 桌面客户端；如果客户端正在启动，请稍候。',
      configInvalid: 'FreeCode 的本机配置暂时无法解析，可能正在写入。稍后会自动重试；若持续出现，请重启 FreeCode。',
      configUnsupported: 'FreeCode 的本机中继配置未通过格式或安全校验。请更新 FreeCode 与插件后重试。',
      configNoModels: 'FreeCode 当前没有向本机中继提供任何模型。请在客户端确认账号的可用模型。',
      authErrorHint: '中继端口可访问，但临时密钥未通过校验。若 FreeCode 刚刚重启，插件会自动重新发现；否则请确认客户端仍在运行。',
      relayLabel: '中继地址',
      quotaHeading: '额度预览',
      quotaSource: '来自 FreeCode 客户端缓存',
      quotaUpdated: '更新于 ',
      quotaPromotionSuffix: '活动额度',
      quotaRemaining: '剩余',
      quotaUsed: '已用',
      quotaAvailable: '可用',
      quotaExhausted: '已用尽',
      quotaNotAvailable: '暂不可用',
      quotaUnavailable: 'FreeCode 客户端尚未缓存可预览的额度数据。',
      quotaOtherModels: '其他模型的额度未在客户端缓存中提供预览。',
      quotaPreviewNote: '预览来自 FreeCode 客户端本地缓存，可能稍有延迟。',
      quotaReset: '重置于 ',
      modelsHeading: '可用模型',
      modelsEmpty: '暂无可用模型。',
      contextLabel: '声明上下文',
      contextMeasuredLabel: '实测上下文',
      outputLabel: '声明最大输出',
      imageSupport: '声明支持图片',
      textOnly: '未声明图片',
      capabilityNote: 'DeepSeek Flash 1214 与 Gemini Helium 的上下文窗口经 FreeCode 上游实测为 1,048,576 tokens；Muse Ember 尚未实测，沿用声明值。最大输出与图片能力仍来自 FreeCode 目录声明，不是逐项生成实测。',
      usageHint: '在输入框的模型选择器中选择 FreeCode 分组下的模型即可开始对话。',
      privacyNote: '插件只读取本机 FreeCode 客户端生成的中继地址与临时密钥；密钥仅保存在内存，不会显示或发送到浏览器。',
      testNote: '测试会向首个模型发送一条短消息，消耗少量 FreeCode 额度。',
      testOk: '测试成功，模型返回：',
      testNoText: '模型没有返回文本。',
      testFailed: '测试失败：',
      statusFailed: '读取状态失败：',
      errorNotReady: '中继尚未就绪。',
      errorTestInProgress: '已有测试正在进行，请稍候。',
      errorTimeout: '请求超时，请检查 FreeCode 客户端后重试。',
      errorModelNotFound: '模型不在当前 FreeCode 目录中。',
      errorInvalidRequest: '测试请求无效。',
      errorRequestFailed: '无法连接 DSH 插件接口。',
      errorGeneric: '发生未知错误。',
      technicalCode: '错误码',
    };

    const en = {
      brand: 'FreeCode',
      dialogTitle: 'FreeCode Connect',
      dialogSubtitle: 'Local relay · free models',
      directSubtitle: 'Browser direct · no desktop app',
      directHeading: 'Direct mode',
      directSignedOutTitle: 'Client-free direct mode',
      directSignedOutHint: 'Sign in to FreeCode with your browser. The desktop app is not required; credentials stay in the DSH credential store.',
      directLogin: 'Sign in with browser',
      directStarting: 'Requesting device code…',
      directPendingTitle: 'Waiting for browser confirmation',
      directPendingHint: 'Open the FreeCode authorization page in your browser and confirm the device code below.',
      directOpen: 'Open authorization page',
      directCode: 'Device code',
      directExpires: 'Expires ',
      directPolling: 'Waiting for confirmation…',
      directCancel: 'Cancel sign-in',
      directSignedInTitle: 'Browser direct mode is signed in',
      directSignedInHint: 'Inference and usage come straight from your FreeCode account without the desktop app.',
      directAccount: 'Account',
      directLogout: 'Sign out of direct mode',
      directLoggingOut: 'Signing out…',
      directExpiredTitle: 'Direct sign-in expired',
      directExpiredHint: 'The credential could not be refreshed. Sign in with your browser again.',
      directErrorTitle: 'Direct request failed',
      directErrorHint: 'Check the proxy connection and try again; sign in again if the credential has expired.',
      directLoginFailed: 'Browser sign-in failed: ',
      directLogoutFailed: 'Could not sign out of direct mode: ',
      directCodeExpired: 'The device code expired. Request a new one.',
      directPrivacyNote: 'Access tokens, rotating refresh tokens, and the DPoP private key stay in the DSH local credential store. They are never sent to this browser UI or written to plugin settings.',
      directUsageSource: 'From the FreeCode account usage API',
      directUsageToday: 'Today’s allowance',
      directUsageReset: 'Resets ',
      directUsageTokens: 'Tokens',
      directUsageMessages: 'Messages',
      directUsageUnavailable: 'Account usage is temporarily unavailable. The plugin retries automatically.',
      directUsageNote: 'Today’s allowance and token/message totals come from the FreeCode account API and cover daily free-model usage; the Helium promotion may have separate rules.',
      directReadyTitle: 'Browser direct mode connected',
      directReadyHint: 'DSH is reaching models directly through the FreeCode account signed in from your browser. No desktop client is required.',
      directRegistrationTitle: 'Direct mode is signed in, but the provider could not register',
      close: 'Close',
      checking: 'Checking',
      connected: 'Connected',
      offline: 'Offline',
      waiting: 'Waiting for app',
      notReady: 'Not registered',
      unavailable: 'Status unavailable',
      configError: 'Config error',
      authError: 'Relay key rejected',
      refresh: 'Refresh status',
      refreshing: 'Refreshing…',
      starOnGithub: 'Star on GitHub ⭐',
      test: 'Test connection',
      testing: 'Testing…',
      statusHeading: 'Connection',
      connectedTitle: 'Desktop relay connected',
      offlineTitle: 'FreeCode desktop relay is offline',
      waitingTitle: 'FreeCode desktop app not found yet',
      registrationTitle: 'Relay is reachable, but the provider could not register',
      statusUnavailableTitle: 'Could not read FreeCode status',
      configErrorTitle: 'FreeCode local configuration needs attention',
      authErrorTitle: 'The FreeCode relay rejected the current key',
      connectedHint: 'DSH is using free models through the local FreeCode relay.',
      offlineHint: 'Open the FreeCode desktop app and stay signed in. The plugin rediscovers the relay automatically; no DSH restart is needed.',
      waitingHint: 'Open the signed-in FreeCode desktop app. Once its local relay is detected, the models appear automatically in the DSH model picker.',
      registrationHint: 'Check the plugin log or DSH model settings to confirm no other provider owns the freecode route.',
      statusUnavailableHint: 'The DSH plugin endpoint is temporarily unavailable. Try again shortly; if it persists, check that the plugin is still running.',
      configNotFound: 'The FreeCode local relay config was not found. Open and sign in to the FreeCode desktop app; if it is still starting, wait a moment.',
      configInvalid: 'The local FreeCode config could not be parsed, possibly because it is being rewritten. The plugin retries automatically; if this persists, restart FreeCode.',
      configUnsupported: 'The local FreeCode relay config failed format or security validation. Update FreeCode and the plugin, then try again.',
      configNoModels: 'FreeCode is not exposing any models through its local relay. Check the models available to your account in the app.',
      authErrorHint: 'The relay port is reachable, but the temporary key was not accepted. If FreeCode just restarted, the plugin will rediscover it automatically; otherwise confirm the app is still running.',
      relayLabel: 'Relay',
      quotaHeading: 'Quota preview',
      quotaSource: 'From FreeCode app cache',
      quotaUpdated: 'Updated ',
      quotaPromotionSuffix: 'promo quota',
      quotaRemaining: 'Remaining',
      quotaUsed: 'Used',
      quotaAvailable: 'Available',
      quotaExhausted: 'Exhausted',
      quotaNotAvailable: 'Unavailable',
      quotaUnavailable: 'The FreeCode app has not cached any quota preview yet.',
      quotaOtherModels: 'Quota previews for the other models are not exposed in the app cache.',
      quotaPreviewNote: 'Preview comes from the local FreeCode app cache and may lag slightly.',
      quotaReset: 'Resets ',
      modelsHeading: 'Available models',
      modelsEmpty: 'No models are available yet.',
      contextLabel: 'Declared context',
      contextMeasuredLabel: 'Measured context',
      outputLabel: 'Declared max output',
      imageSupport: 'Declared image input',
      textOnly: 'No declared image input',
      capabilityNote: 'DeepSeek Flash 1214 and Gemini Helium were measured against the live FreeCode upstream at a 1,048,576-token context window; Muse Ember has not been measured and keeps its declared value. Max output and image input remain catalog declarations, not generation benchmarks.',
      usageHint: 'Choose a model from the FreeCode group in the composer model picker to start.',
      privacyNote: 'The plugin only reads the relay address and temporary key generated by the local FreeCode app. The key stays in host memory and is never shown or sent to the browser.',
      testNote: 'The test sends a short message to the first model and uses a small amount of FreeCode quota.',
      testOk: 'Test passed. Model replied: ',
      testNoText: 'The model returned no text.',
      testFailed: 'Test failed: ',
      statusFailed: 'Could not read status: ',
      errorNotReady: 'The relay is not ready yet.',
      errorTestInProgress: 'Another test is already running. Try again shortly.',
      errorTimeout: 'The request timed out. Check the FreeCode app and try again.',
      errorModelNotFound: 'That model is not in the current FreeCode catalog.',
      errorInvalidRequest: 'The test request was invalid.',
      errorRequestFailed: 'Could not reach the DSH plugin endpoint.',
      errorGeneric: 'An unknown error occurred.',
      technicalCode: 'Error code',
    };

    const css = `
      .fcc-trigger { display: inline-flex; align-items: center; gap: 6px; border: 0; font: inherit; font-size: 12px; padding: 5px 7px; max-width: min(210px, 34vw); color: var(--dsw-alias-label-secondary); background: transparent; cursor: pointer; border-radius: 8px; white-space: nowrap; }
      .fcc-trigger:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-trigger:focus-visible, .fcc-button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .fcc-trigger-text { overflow: hidden; text-overflow: ellipsis; }
      .fcc-mark { flex: none; display: block; }
      .fcc-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-idle-primary); }
      .fcc-dot.is-ready { background: var(--dsw-alias-state-success-primary); }
      .fcc-dot.is-warn { background: var(--dsw-alias-state-warn-primary); }
      .fcc-dot.is-error { background: var(--dsw-alias-state-error-primary); }
      .fcc-dialog { box-sizing: border-box; width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; overscroll-behavior: contain; padding: clamp(16px, 4vw, 24px); color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; font: inherit; font-size: 13px; line-height: 1.5; }
      .fcc-dialog::backdrop { background: rgb(0 0 0 / 42%); }
      .fcc-dialog h2, .fcc-dialog h3, .fcc-dialog p { margin: 0; }
      .fcc-dialog h2 { font-size: 19px; line-height: 1.25; }
      .fcc-dialog h3 { font-size: 13px; font-weight: 650; }
      .fcc-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .fcc-title { display: flex; align-items: center; gap: 9px; min-width: 0; }
      .fcc-title small { display: block; font-size: 11px; font-weight: 450; color: var(--dsw-alias-label-secondary); margin-top: 2px; }
      .fcc-body { display: grid; gap: 14px; margin-top: 16px; }
      .fcc-card { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 12px; display: grid; gap: 8px; background: var(--dsw-alias-bg-layer-2); }
      .fcc-statusline { display: flex; align-items: center; gap: 8px; font-weight: 600; }
      .fcc-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .fcc-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .fcc-button { font: inherit; font-size: 12px; line-height: 1.25; cursor: pointer; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; color: var(--dsw-alias-label-primary); background: transparent; padding: 7px 11px; }
      .fcc-button:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-button:disabled { opacity: .5; cursor: default; }
      .fcc-button-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); font-weight: 600; }
      .fcc-button-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
      .fcc-link { text-decoration: none; display: inline-flex; align-items: center; }
      .fcc-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 20px; line-height: 1.3; font-weight: 700; letter-spacing: .12em; user-select: all; overflow-wrap: anywhere; }
      .fcc-account { overflow-wrap: anywhere; }
      .fcc-section { display: grid; gap: 8px; }
      .fcc-quota-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
      .fcc-quota-card { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 12px; display: grid; gap: 8px; background: var(--dsw-alias-bg-layer-2); }
      .fcc-quota-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
      .fcc-quota-remaining { font-weight: 650; font-variant-numeric: tabular-nums; }
      .fcc-quota-remaining.is-off { color: var(--dsw-alias-state-warn-primary); }
      .fcc-quota-track { height: 6px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent); }
      .fcc-quota-fill { height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); }
      .fcc-quota-fill.is-off { background: var(--dsw-alias-state-warn-primary); }
      .fcc-quota-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .fcc-models { list-style: none; margin: 0; padding: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden; }
      .fcc-model { padding: 10px 12px; display: grid; gap: 3px; }
      .fcc-model + .fcc-model { border-top: 1px solid var(--dsw-alias-border-l1); }
      .fcc-model-top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; align-items: baseline; }
      .fcc-model-quota { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .fcc-model-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .fcc-message { font-size: 12px; overflow-wrap: anywhere; }
      .fcc-message.is-ok { color: var(--dsw-alias-state-success-primary); }
      .fcc-message.is-error { color: var(--dsw-alias-state-error-primary); }
    `;

    async function api(path, { method = 'GET', body, signal, timeout = 30_000 } = {}) {
      const controller = new AbortController();
      const forward = () => controller.abort(signal.reason);
      if (signal?.aborted) forward();
      else signal?.addEventListener('abort', forward, { once: true });
      const timer = window.setTimeout(() => {
        controller.abort(new DOMException('Request timed out', 'TimeoutError'));
      }, timeout);
      try {
        const response = await fetch(`/api/freecode${path}`, {
          method,
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          ...(body === undefined ? {} : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || typeof data !== 'object') {
          const error = new Error(typeof data?.code === 'string' ? data.code : 'request_failed');
          error.code = typeof data?.code === 'string' ? data.code : response.ok ? 'request_failed' : `http_${response.status}`;
          error.data = data && typeof data === 'object' ? data : null;
          throw error;
        }
        return data;
      } finally {
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', forward);
      }
    }

    function formatCount(value) {
      if (!Number.isFinite(value) || value <= 0) return '—';
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined).format(value);
      } catch {
        return String(value);
      }
    }

    function formatPercent(value) {
      if (!Number.isFinite(value)) return '—';
      const abs = Math.abs(value);
      const maximumFractionDigits = abs > 0 && abs < 0.0001 ? 4 : abs < 0.001 ? 3 : 2;
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, {
          style: 'percent', maximumFractionDigits,
        }).format(value);
      } catch {
        return `${(value * 100).toFixed(2)}%`;
      }
    }

    function formatReset(value) {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return null;
      try {
        return new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
          year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        }).format(date);
      } catch {
        return date.toLocaleString();
      }
    }

    function formatClock(value) {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return null;
      try {
        return new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
          hour: '2-digit', minute: '2-digit', second: '2-digit',
        }).format(date);
      } catch {
        return date.toLocaleTimeString();
      }
    }

    function Mark({ size = 16 }) {
      const rawId = useId();
      const gradientId = `fcc-plug-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      return h('svg', {
        className: 'fcc-mark', width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': 'true',
      },
      h('defs', null, h('linearGradient', {
        id: gradientId, x1: '11', y1: '14', x2: '25', y2: '30', gradientUnits: 'userSpaceOnUse',
      },
      h('stop', { stopColor: '#18A999' }),
      h('stop', { offset: '1', stopColor: '#0B7F8C' }))),
      h('path', { d: 'M14 8.75V15.25M22 8.75V15.25', stroke: '#E9A23B', strokeWidth: '2.5', strokeLinecap: 'round' }),
      h('rect', { x: '9.75', y: '14', width: '16.5', height: '15.25', rx: '5.25', fill: `url(#${gradientId})` }),
      h('path', { d: 'M18 29.25V32', stroke: '#0B8790', strokeWidth: '2.5', strokeLinecap: 'round' }),
      h('path', { d: 'M18.25 17.25L14.75 22.15H18L17.75 25.85L21.35 20.7H18.05L18.25 17.25Z', fill: '#F8FBFB' }));
    }

    function FreeCodeControl({ t }) {
      const [status, setStatus] = useState(null);
      const [loading, setLoading] = useState(true);
      const [refreshing, setRefreshing] = useState(false);
      const [loadError, setLoadError] = useState(null);
      const [testState, setTestState] = useState(null);
      const [authState, setAuthState] = useState({ phase: 'idle' });
      const dialog = useRef(null);
      const trigger = useRef(null);
      const requests = useRef({});
      const titleId = useId();

      async function fetchStatus(manual = false) {
        if (manual) setRefreshing(true);
        requests.current.status?.abort();
        const controller = new AbortController();
        requests.current.status = controller;
        try {
          const data = await api('/status', { signal: controller.signal });
          if (requests.current.status === controller) {
            setStatus(data);
            setLoadError(null);
          }
        } catch (error) {
          if (error?.name !== 'AbortError' && requests.current.status === controller) {
            setLoadError(typeof error?.code === 'string' ? error.code : 'request_failed');
          }
        } finally {
          if (requests.current.status === controller) {
            delete requests.current.status;
            setLoading(false);
            setRefreshing(false);
          }
        }
      }

      useEffect(() => {
        fetchStatus(false);
        const timer = window.setInterval(() => fetchStatus(false), 15_000);
        return () => {
          window.clearInterval(timer);
          requests.current.status?.abort();
          requests.current.test?.abort();
        };
      }, []);

      useEffect(() => {
        if (status && status.ready !== true) setTestState(null);
      }, [status?.ready]);

      const pendingAuth = status?.direct?.pending;
      const pendingCode = pendingAuth?.userCode;

      useEffect(() => {
        if (!pendingCode) return undefined;
        let stopped = false;
        let timer;
        const schedule = (ms) => {
          if (!stopped) timer = window.setTimeout(tick, ms);
        };
        async function tick() {
          try {
            const result = await api('/auth/poll', { method: 'POST', timeout: 25_000 });
            if (stopped) return;
            if (result.status === 'signed_in') {
              setStatus(prev => prev ? { ...prev, direct: { ...prev.direct, pending: undefined } } : prev);
              setAuthState({ phase: 'idle' });
              fetchStatus(false);
              return;
            }
            if (result.status === 'pending') {
              schedule(Math.max(2, Number(result.interval) || 5) * 1000);
              return;
            }
            setStatus(prev => prev ? { ...prev, direct: { ...prev.direct, pending: undefined } } : prev);
            setAuthState({
              phase: 'error',
              message: result.status === 'expired'
                ? t('directCodeExpired')
                : `${t('directLoginFailed')}${typeof result.code === 'string' ? result.code : 'unknown'}`,
            });
            fetchStatus(false);
          } catch {
            // A transient poll failure must not discard the pending device code.
            schedule(5_000);
          }
        }
        schedule(Math.max(2, Number(pendingAuth?.interval) || 5) * 1000);
        return () => {
          stopped = true;
          if (timer) window.clearTimeout(timer);
        };
      }, [pendingCode]);

      async function runTest() {
        if (!status?.ready || !status.models?.length) return;
        requests.current.test?.abort();
        const controller = new AbortController();
        requests.current.test = controller;
        setTestState({ phase: 'pending' });
        try {
          const result = await api('/test', {
            method: 'POST',
            body: { model: status.models[0].id },
            signal: controller.signal,
            timeout: 85_000,
          });
          if (requests.current.test === controller) {
            const reply = typeof result.text === 'string' && result.text.trim() ? result.text.trim() : t('testNoText');
            const seconds = Number.isFinite(result.latencyMs) ? ` (${(result.latencyMs / 1000).toFixed(1)}s)` : '';
            setTestState({ phase: 'ok', text: `${t('testOk')}${reply}${seconds}` });
            fetchStatus(false);
          }
        } catch (error) {
          if (error?.name !== 'AbortError' && requests.current.test === controller) {
            const code = typeof error?.code === 'string' ? error.code : 'request_failed';
            const key = {
              not_ready: 'errorNotReady',
              test_in_progress: 'errorTestInProgress',
              timeout: 'errorTimeout',
              model_not_found: 'errorModelNotFound',
              invalid_request: 'errorInvalidRequest',
              request_failed: 'errorRequestFailed',
            }[code];
            let detail = key ? t(key) : `${t('errorGeneric')} (${t('technicalCode')}: ${code})`;
            if (typeof error?.data?.message === 'string' && error.data.message.trim()) detail += ` — ${error.data.message.trim()}`;
            setTestState({ phase: 'error', text: `${t('testFailed')}${detail}` });
          }
        } finally {
          if (requests.current.test === controller) delete requests.current.test;
        }
      }

      async function startLogin() {
        if (authState.phase === 'starting') return;
        setAuthState({ phase: 'starting' });
        try {
          const result = await api('/auth/start', { method: 'POST', timeout: 30_000 });
          if (result.status === 'signed_in') {
            setAuthState({ phase: 'idle' });
            await fetchStatus(false);
            return;
          }
          setStatus(prev => prev ? { ...prev, direct: { ...prev.direct, pending: result } } : prev);
          setAuthState({ phase: 'idle' });
          fetchStatus(false);
        } catch (error) {
          setAuthState({ phase: 'error', message: `${t('directLoginFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}` });
        }
      }

      async function cancelLogin() {
        try {
          await api('/auth/cancel', { method: 'POST', timeout: 10_000 });
        } catch {
          // The local pending code also expires on its own.
        }
        setStatus(prev => prev ? { ...prev, direct: { ...prev.direct, pending: undefined } } : prev);
        setAuthState({ phase: 'idle' });
        fetchStatus(false);
      }

      async function logoutDirect() {
        if (authState.phase === 'signing_out') return;
        setAuthState({ phase: 'signing_out' });
        try {
          await api('/auth/logout', { method: 'POST', timeout: 15_000 });
          setAuthState({ phase: 'idle' });
          await fetchStatus(false);
        } catch (error) {
          setAuthState({ phase: 'error', message: `${t('directLogoutFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}` });
        }
      }

      const ready = status?.ready === true;
      const directMode = ready && status?.mode === 'direct';
      const direct = status?.direct && typeof status.direct === 'object' ? status.direct : {};
      const directSignedIn = direct.signedIn === true;
      const directActive = direct.active === true;
      const directUsage = directMode && direct.usage && typeof direct.usage === 'object' ? direct.usage : null;
      const discovered = status?.relay?.discovered === true;
      const models = Array.isArray(status?.models) ? status.models : [];
      const quota = status?.quota?.ok === true ? status.quota : null;
      const promotion = quota?.promotion && typeof quota.promotion === 'object' ? quota.promotion : null;
      const quotaObserved = quota ? formatClock(quota.observedAt) : null;
      const promotionUsed = promotion && Number.isFinite(promotion.usedRatio) ? Math.max(0, promotion.usedRatio) : null;
      const promotionRemaining = promotion && Number.isFinite(promotion.remainingRatio)
        ? Math.max(0, promotion.remainingRatio)
        : promotionUsed === null ? null : Math.max(0, 1 - promotionUsed);
      const promotionOk = Boolean(promotion) && promotion.available !== false && (promotionRemaining === null || promotionRemaining > 0);
      const promotionBar = promotionUsed === null ? 0 : Math.min(100, Math.max(0, promotionUsed * 100));
      const promotionReset = promotion?.resetsAt ? formatReset(promotion.resetsAt) : null;
      const configErrorKeys = {
        config_not_found: 'configNotFound',
        config_unreadable: 'configNotFound',
        invalid_config_json: 'configInvalid',
        invalid_config: 'configInvalid',
        no_models: 'configNoModels',
      };
      function configErrorMessage(code) {
        const key = configErrorKeys[code];
        return key ? t(key) : t('configUnsupported');
      }
      let dotClass = '';
      let summary = t('checking');
      let statusTitle = t('checking');
      let statusHint = t('checking');
      let statusDetail = null;
      if (status) {
        if (ready && status.mode === 'direct') {
          dotClass = 'is-ready';
          summary = t('connected');
          statusTitle = t('directReadyTitle');
          statusHint = t('directReadyHint');
        } else if (ready) {
          dotClass = 'is-ready';
          summary = t('connected');
          statusTitle = t('connectedTitle');
          statusHint = t('connectedHint');
        } else if (status.mode === 'direct') {
          dotClass = 'is-error';
          summary = t('notReady');
          statusTitle = t('directRegistrationTitle');
          statusHint = t('registrationHint');
          statusDetail = typeof status.error === 'string' ? status.error : null;
        } else if (status.configError) {
          dotClass = 'is-error';
          summary = t('configError');
          statusTitle = t('configErrorTitle');
          statusHint = configErrorMessage(status.configError);
          statusDetail = status.configError;
        } else if (!status.registered && discovered) {
          dotClass = 'is-error';
          summary = t('notReady');
          statusTitle = t('registrationTitle');
          statusHint = t('registrationHint');
          statusDetail = typeof status.error === 'string' ? status.error : null;
        } else if (status.error === 'relay_auth_rejected' || (status.relay?.reachable && status.relay?.authenticated === false)) {
          dotClass = 'is-warn';
          summary = t('authError');
          statusTitle = t('authErrorTitle');
          statusHint = t('authErrorHint');
          statusDetail = 'relay_auth_rejected';
        } else if (status.registered && discovered) {
          dotClass = 'is-warn';
          summary = t('offline');
          statusTitle = t('offlineTitle');
          statusHint = t('offlineHint');
        } else {
          summary = t('waiting');
          statusTitle = t('waitingTitle');
          statusHint = t('waitingHint');
        }
      } else if (!loading && loadError) {
        dotClass = 'is-error';
        summary = t('unavailable');
        statusTitle = t('statusUnavailableTitle');
        statusHint = t('statusUnavailableHint');
        statusDetail = loadError;
      }
      const tooltip = ready
        ? `${t('brand')}: ${t('connected')} (${models.length})`
        : `${t('brand')}: ${summary}`;

      function open() {
        setLoadError(null);
        dialog.current?.showModal();
        fetchStatus(false);
      }

      function close() {
        dialog.current?.close();
      }

      function modelRow(model) {
        const image = Array.isArray(model.input) && model.input.includes('image') ? t('imageSupport') : t('textOnly');
        const modelQuota = status?.mode !== 'direct' && promotion && promotion.model === model.id && promotionRemaining !== null
          ? `${t('quotaRemaining')} ${formatPercent(promotionRemaining)}`
          : null;
        return h('li', { key: model.id, className: 'fcc-model', 'data-model-id': model.id },
          h('div', { className: 'fcc-model-top' },
            h('strong', null, model.name || model.id),
            modelQuota && h('span', { className: 'fcc-model-quota' }, modelQuota)),
          h('div', { className: 'fcc-model-meta' },
            h('span', null, `${t(model.contextMeasured ? 'contextMeasuredLabel' : 'contextLabel')} ${formatCount(model.contextWindow)}`),
            h('span', null, `${t('outputLabel')} ${formatCount(model.maxTokens)}`),
            h('span', null, image)));
      }

      function directPanel() {
        const starting = authState.phase === 'starting';
        const signingOut = authState.phase === 'signing_out';
        const accountParts = [direct.account?.name, direct.account?.email].filter(part => typeof part === 'string' && part.trim());
        let content;
        if (directActive && directSignedIn) {
          content = [
            h('strong', { key: 'title' }, t('directSignedInTitle')),
            h('p', { key: 'hint', className: 'fcc-muted' }, t('directSignedInHint')),
            accountParts.length > 0 && h('p', { key: 'account', className: 'fcc-muted fcc-account' }, `${t('directAccount')} · ${accountParts.join(' · ')}`),
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', {
                type: 'button', className: 'fcc-button', disabled: signingOut, onClick: logoutDirect,
              }, signingOut ? t('directLoggingOut') : t('directLogout'))),
          ];
        } else if (pendingCode) {
          const openUri = pendingAuth.verificationUriComplete || pendingAuth.verificationUri;
          const expiry = formatClock(pendingAuth.expiresAt);
          content = [
            h('strong', { key: 'title' }, t('directPendingTitle')),
            h('p', { key: 'hint', className: 'fcc-muted' }, t('directPendingHint')),
            openUri && h('div', { key: 'open', className: 'fcc-actions' },
              h('a', {
                className: 'fcc-button fcc-button-primary fcc-link',
                href: openUri,
                target: '_blank',
                rel: 'noopener noreferrer',
              }, t('directOpen'))),
            h('div', { key: 'code' },
              h('div', { className: 'fcc-muted' }, t('directCode')),
              h('div', { className: 'fcc-code', 'aria-label': `${t('directCode')} ${pendingCode}` }, pendingCode)),
            h('p', { key: 'polling', className: 'fcc-muted' }, `${t('directPolling')}${expiry ? ` · ${t('directExpires')}${expiry}` : ''}`),
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', { type: 'button', className: 'fcc-button', onClick: cancelLogin }, t('directCancel'))),
          ];
        } else if (direct.needsLogin) {
          content = [
            h('strong', { key: 'title' }, t('directExpiredTitle')),
            h('p', { key: 'hint', className: 'fcc-muted' }, t('directExpiredHint')),
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', {
                type: 'button', className: 'fcc-button fcc-button-primary', disabled: starting, onClick: startLogin,
              }, starting ? t('directStarting') : t('directLogin'))),
          ];
        } else {
          content = [
            h('strong', { key: 'title' }, t('directSignedOutTitle')),
            h('p', { key: 'hint', className: 'fcc-muted' }, t('directSignedOutHint')),
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', {
                type: 'button', className: 'fcc-button fcc-button-primary', disabled: starting, onClick: startLogin,
              }, starting ? t('directStarting') : t('directLogin'))),
          ];
        }
        return h('section', { className: 'fcc-card', 'aria-label': t('directHeading') },
          h('div', { className: 'fcc-statusline' },
            h('span', { className: `fcc-dot ${directActive && directSignedIn ? 'is-ready' : direct.needsLogin ? 'is-warn' : ''}` }),
            h('strong', null, t('directHeading'))),
          ...content,
          direct.remoteError && directActive && h('p', { className: 'fcc-muted' }, `${t('technicalCode')} · ${direct.remoteError}`),
          authState.phase === 'error' && authState.message && h('p', { className: 'fcc-message is-error', role: 'alert' }, authState.message),
          h('p', { className: 'fcc-muted' }, t('directPrivacyNote')));
      }

      function quotaSection() {
        if (directMode) {
          const today = directUsage?.today && typeof directUsage.today === 'object' ? directUsage.today : {};
          const totals = directUsage?.totals && typeof directUsage.totals === 'object' ? directUsage.totals : {};
          const used = Number.isFinite(today.usedRatio) ? Math.max(0, today.usedRatio) : null;
          const remaining = Number.isFinite(today.remainingRatio)
            ? Math.max(0, Math.min(1, today.remainingRatio))
            : used === null ? null : Math.max(0, 1 - used);
          const available = remaining === null || remaining > 0;
          const bar = used === null ? 0 : Math.min(100, Math.max(0, used * 100));
          const reset = today.resetsAt ? formatReset(today.resetsAt) : null;
          const observed = direct.usageFetchedAt ? formatClock(direct.usageFetchedAt) : null;
          return h('section', { className: 'fcc-section', 'aria-label': t('quotaHeading') },
            h('div', { className: 'fcc-quota-head' },
              h('h3', null, t('quotaHeading')),
              observed && h('span', { className: 'fcc-muted' }, `${t('directUsageSource')} · ${t('quotaUpdated')}${observed}`)),
            directUsage
              ? h('div', { className: 'fcc-quota-card' },
                  h('div', { className: 'fcc-quota-top' },
                    h('strong', null, t('directUsageToday')),
                    h('span', { className: `fcc-quota-remaining ${available ? '' : 'is-off'}` },
                      `${t('quotaRemaining')} ${formatPercent(remaining)}`)),
                  h('div', {
                    className: 'fcc-quota-track',
                    role: 'progressbar',
                    'aria-label': `${t('directUsageToday')} ${t('quotaUsed')}`,
                    'aria-valuemin': 0,
                    'aria-valuemax': 100,
                    ...(used === null ? {} : { 'aria-valuenow': Math.round(Math.min(1, used) * 100) }),
                  }, h('div', { className: `fcc-quota-fill ${available ? '' : 'is-off'}`, style: { width: `${bar}%` } })),
                  h('div', { className: 'fcc-quota-meta' },
                    h('span', null, `${t('quotaUsed')} ${formatPercent(used)}`),
                    h('span', null, available ? t('quotaAvailable') : t('quotaExhausted')),
                    reset && h('span', null, `${t('directUsageReset')}${reset}`)),
                  (Number.isFinite(totals.tokens) || Number.isFinite(totals.messages)) && h('div', { className: 'fcc-quota-meta' },
                    Number.isFinite(totals.tokens) && h('span', null, `${t('directUsageTokens')} ${formatCount(totals.tokens)}`),
                    Number.isFinite(totals.messages) && h('span', null, `${t('directUsageMessages')} ${formatCount(totals.messages)}`)),
                  h('p', { className: 'fcc-muted' }, t('directUsageNote')))
              : h('p', { className: 'fcc-muted' }, t('directUsageUnavailable')));
        }
        return h('section', { className: 'fcc-section', 'aria-label': t('quotaHeading') },
          h('div', { className: 'fcc-quota-head' },
            h('h3', null, t('quotaHeading')),
            quota && quotaObserved && h('span', { className: 'fcc-muted' }, `${t('quotaSource')} · ${t('quotaUpdated')}${quotaObserved}`)),
          promotion
            ? h('div', { className: 'fcc-quota-card' },
                h('div', { className: 'fcc-quota-top' },
                  h('strong', null, `${promotion.label || promotion.model} · ${t('quotaPromotionSuffix')}`),
                  h('span', { className: `fcc-quota-remaining ${promotionOk ? '' : 'is-off'}` },
                    `${t('quotaRemaining')} ${formatPercent(promotionRemaining)}`)),
                h('div', {
                  className: 'fcc-quota-track',
                  role: 'progressbar',
                  'aria-label': `${promotion.label || promotion.model} ${t('quotaUsed')}`,
                  'aria-valuemin': 0,
                  'aria-valuemax': 100,
                  ...(promotionUsed === null ? {} : { 'aria-valuenow': Math.round(Math.min(1, promotionUsed) * 100) }),
                }, h('div', { className: `fcc-quota-fill ${promotionOk ? '' : 'is-off'}`, style: { width: `${promotionBar}%` } })),
                h('div', { className: 'fcc-quota-meta' },
                  h('span', null, `${t('quotaUsed')} ${formatPercent(promotionUsed)}`),
                  h('span', null, promotionOk ? t('quotaAvailable') : (promotionRemaining === 0 ? t('quotaExhausted') : t('quotaNotAvailable'))),
                  promotionReset && h('span', null, `${t('quotaReset')}${promotionReset}`)),
                h('p', { className: 'fcc-muted' }, t('quotaOtherModels')),
                h('p', { className: 'fcc-muted' }, t('quotaPreviewNote')))
            : h('p', { className: 'fcc-muted' }, t('quotaUnavailable')));
      }

      return h(Fragment, null,
        h('style', null, css),
        h('button', {
          type: 'button',
          ref: trigger,
          className: 'fcc-trigger',
          title: tooltip,
          'aria-label': tooltip,
          'aria-haspopup': 'dialog',
          onClick: open,
        },
        h(Mark, { size: 16 }),
        h('span', { className: `fcc-dot ${dotClass}` }),
        h('span', { className: 'fcc-trigger-text' }, `${t('brand')} · ${summary}`)),
        h('dialog', {
          ref: dialog,
          className: 'fcc-dialog',
          'aria-labelledby': titleId,
          onClose() {
            setTestState(null);
            setLoadError(null);
            trigger.current?.focus();
          },
          onKeyDown(event) {
            if (event.key === 'Escape') event.stopPropagation();
          },
        },
        h('header', { className: 'fcc-head' },
          h('div', { className: 'fcc-title' },
            h(Mark, { size: 30 }),
            h('div', null,
              h('h2', { id: titleId }, t('dialogTitle')),
              h('small', null, t(status?.mode === 'direct' ? 'directSubtitle' : 'dialogSubtitle')))),
          h('div', { className: 'fcc-actions' },
            h('a', {
              className: 'fcc-button fcc-button-primary fcc-link',
              href: GITHUB_REPO_URL,
              target: '_blank',
              rel: 'noopener noreferrer',
            }, t('starOnGithub')),
            h('button', { type: 'button', className: 'fcc-button', onClick: close }, t('close')))),
        h('div', { className: 'fcc-body' },
          h('section', { className: 'fcc-card', 'aria-label': t('statusHeading') },
            h('div', { className: 'fcc-statusline' },
              h('span', { className: `fcc-dot ${dotClass}` }),
              h('span', null, statusTitle)),
            h('p', { className: 'fcc-muted' }, statusHint),
            statusDetail && h('p', { className: 'fcc-muted' }, `${t('technicalCode')} · ${statusDetail}`),
            ready && status?.mode !== 'direct' && status?.relay?.origin && h('p', { className: 'fcc-muted' }, `${t('relayLabel')} · ${status.relay.origin}`),
            h('div', { className: 'fcc-actions' },
              h('button', {
                type: 'button', className: 'fcc-button', disabled: refreshing, onClick: () => fetchStatus(true),
              }, refreshing ? t('refreshing') : t('refresh')),
              h('button', {
                type: 'button',
                className: 'fcc-button fcc-button-primary',
                disabled: !ready || !models.length || testState?.phase === 'pending',
                onClick: runTest,
              }, testState?.phase === 'pending' ? t('testing') : t('test'))),
            ready && h('p', { className: 'fcc-muted' }, t('testNote')),
            testState && testState.phase !== 'pending' && h('p', {
              className: `fcc-message ${testState.phase === 'ok' ? 'is-ok' : 'is-error'}`,
              role: 'status',
            }, testState.text),
            loadError && status && h('p', { className: 'fcc-message is-error', role: 'alert' }, `${t('statusFailed')}${loadError}`),
            loading && !status && h('p', { className: 'fcc-muted' }, t('checking'))),
          directPanel(),
          quotaSection(),
          h('section', { className: 'fcc-section', 'aria-label': t('modelsHeading') },
            h('h3', null, `${t('modelsHeading')}${models.length ? ` (${models.length})` : ''}`),
            models.length
              ? h('ul', { className: 'fcc-models' }, models.map(modelRow))
              : h('p', { className: 'fcc-muted' }, t('modelsEmpty'))),
          h('p', { className: 'fcc-muted' }, t('capabilityNote')),
          h('p', { className: 'fcc-muted' }, t('usageHint')),
          h('p', { className: 'fcc-muted' }, t(status?.mode === 'direct' ? 'directPrivacyNote' : 'privacyNote')))));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh, en }), 'dsh-freecode-connect: dictionaries');
        const t = ctx.locale.bind(LOCALE_NS);
        ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
          name: 'conversation.input.right',
          id: 'dsh-freecode-connect',
          order: 900,
          locale: LOCALE_NS,
          inject: () => ({ t }),
        }, FreeCodeControl));
      },
    };
  },
});
