/**
 * FreeCode Connect — browser half.
 *
 * Adds a compact status chip beside the composer. Its dialog shows the active
 * connection state, account/relay quota, and discovered models, and can run
 * real model round trips through DSH's LLM service.
 */
window.__ModuleLoader__.load({
  id: 'dsh-freecode-connect',
  factory(require) {
    const { createElement: h, Fragment, useEffect, useId, useRef, useState } = require('react');

    const LOCALE_NS = 'dsh-freecode-connect';
    const GITHUB_REPO_URL = 'https://github.com/AkiraNyx/dsh-freecode-connect';

    const zh = {
      brand: 'FreeCode',
      dialogTitle: 'FreeCode Connect',
      modeDirect: '浏览器直连',
      modeHybrid: '混合模式',
      modeRelay: '桌面中继',
      modeOffline: '未连接',
      close: '关闭',
      dismiss: '收起',
      checking: '检测中',
      connected: '已连接',
      offline: '离线',
      waiting: '未连接',
      notReady: '未注册',
      unavailable: '不可用',
      configError: '配置异常',
      authError: '鉴权失败',
      directExpired: '登录过期',
      directPending: '待确认',
      refresh: '刷新',
      refreshing: '刷新中…',
      starOnGithub: '去 GitHub 点 ⭐',
      test: '测试连接',
      testShort: '测试',
      testing: '测试中…',
      statusHeading: '连接状态',
      directReadyTitle: '浏览器直连',
      hybridReadyTitle: '混合模式',
      connectedTitle: '桌面中继',
      waitingTitle: '未连接',
      offlineTitle: '桌面中继离线',
      directExpiredTitle: '登录已过期',
      directPendingTitle: '等待浏览器确认',
      directRegistrationTitle: '模型提供方未注册',
      registrationTitle: '模型提供方未注册',
      statusUnavailableTitle: '状态不可用',
      configErrorTitle: '配置异常',
      authErrorTitle: '中继鉴权失败',
      waitingHint: '打开 FreeCode 桌面客户端，或使用浏览器登录。',
      offlineHint: '桌面客户端未响应，请确认其仍在运行，或改用浏览器登录。',
      directExpiredHint: '凭据刷新失败，请重新登录。',
      registrationHint: '请确认没有其他提供方占用 freecode 路由。',
      statusUnavailableHint: '插件接口暂时不可用，请稍后刷新。',
      configInvalid: '本机配置暂时无法解析，稍后会自动重试。',
      configUnsupported: '本机配置未通过格式或安全校验。',
      configNoModels: '本机中继未返回任何可用模型。',
      authErrorHint: '中继端口可达，但临时密钥校验失败。',
      directLogin: '浏览器登录',
      addAccount: '添加账号',
      accountsHeading: '账号',
      accountRoute: '路由',
      useAccount: '使用此账号',
      accountInUse: '使用中',
      accountSelectFailed: '切换失败：',
      accountSwitching: '切换中…',
      directSwitch: '切换直连',
      directRelogin: '重新登录',
      directStarting: '请求中…',
      directOpen: '打开授权页',
      directCode: '设备码',
      copy: '复制',
      copied: '已复制',
      directExpires: '有效期至 ',
      directPolling: '等待确认中…',
      directCancel: '取消',
      directLogout: '退出直连',
      directConfirmLogout: '确认退出',
      directLoggingOut: '退出中…',
      directLoginFailed: '登录失败：',
      directLogoutFailed: '退出失败：',
      directCodeExpired: '设备码已过期，请重新获取。',
      quotaHeading: '额度',
      quotaToday: '共享每日额度',
      quotaPromotionSuffix: '活动额度',
      quotaRemaining: '剩余',
      quotaUsed: '已用',
      quotaAvailable: '可用',
      quotaExhausted: '已用尽',
      quotaNotAvailable: '暂不可用',
      quotaUnavailable: '额度暂不可用',
      quotaReset: '重置 ',
      quotaTokens: 'Token',
      quotaMessages: '消息',
      modelsHeading: '可用模型',
      contextShort: '上下文',
      outputShort: '输出',
      imageBadge: '图片',
      routeDirect: '直连',
      routeRelay: '桌面中继',
      museClientOnlyHint: '仅 FreeCode 桌面客户端运行时才可使用 Muse（运行后自动启用混合模式）。',
      museHybridHint: 'Muse 通过本机桌面中继提供，仅在 FreeCode 桌面客户端运行时可用。',
      museRelayHint: '仅 FreeCode 桌面客户端运行时才可使用 Muse。',
      launchDesktop: '启动客户端',
      launchingDesktop: '启动中…',
      launchFailed: '启动失败：',
      launchTimeout: '已启动桌面客户端，但尚未检测到中继，请确认客户端已登录后刷新。',
      testNoText: '无文本返回',
      testOk: '连接正常',
      testFailed: '测试失败：',
      statusFailed: '刷新失败：',
      errorNotReady: '连接尚未就绪',
      errorTestInProgress: '已有测试正在进行',
      errorTimeout: '请求超时',
      errorModelNotFound: '模型不在当前目录中',
      errorInvalidRequest: '请求参数无效',
      errorRequestFailed: '无法连接插件接口',
      errorGeneric: '未知错误',
      technicalCode: '错误码',
    };

    const en = {
      brand: 'FreeCode',
      dialogTitle: 'FreeCode Connect',
      modeDirect: 'Direct',
      modeHybrid: 'Hybrid',
      modeRelay: 'Relay',
      modeOffline: 'Offline',
      close: 'Close',
      dismiss: 'Dismiss',
      checking: 'Checking',
      connected: 'Connected',
      offline: 'Offline',
      waiting: 'Offline',
      notReady: 'Not ready',
      unavailable: 'Unavailable',
      configError: 'Config error',
      authError: 'Auth failed',
      directExpired: 'Expired',
      directPending: 'Pending',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      starOnGithub: 'Star on GitHub ⭐',
      test: 'Test connection',
      testShort: 'Test',
      testing: 'Testing…',
      statusHeading: 'Connection',
      directReadyTitle: 'Browser direct',
      hybridReadyTitle: 'Hybrid mode',
      connectedTitle: 'Desktop relay',
      waitingTitle: 'Not connected',
      offlineTitle: 'Desktop relay offline',
      directExpiredTitle: 'Session expired',
      directPendingTitle: 'Waiting for approval',
      directRegistrationTitle: 'Provider not registered',
      registrationTitle: 'Provider not registered',
      statusUnavailableTitle: 'Status unavailable',
      configErrorTitle: 'Config error',
      authErrorTitle: 'Relay auth failed',
      waitingHint: 'Open the FreeCode desktop app, or sign in with your browser.',
      offlineHint: 'Desktop relay is unreachable. Ensure the app is running, or sign in with your browser.',
      directExpiredHint: 'Could not refresh credentials. Sign in again.',
      registrationHint: 'Check that no other provider owns the freecode route.',
      statusUnavailableHint: 'Plugin endpoint is unavailable. Refresh shortly.',
      configInvalid: 'Local config cannot be parsed yet. Retrying automatically.',
      configUnsupported: 'Local config failed format or security validation.',
      configNoModels: 'Local relay exposed no models.',
      authErrorHint: 'Relay is reachable, but the temporary key was rejected.',
      directLogin: 'Sign in with browser',
      addAccount: 'Add account',
      accountsHeading: 'Accounts',
      accountRoute: 'Route',
      useAccount: 'Use this account',
      accountInUse: 'In use',
      accountSelectFailed: 'Switch failed: ',
      accountSwitching: 'Switching…',
      directSwitch: 'Switch to direct',
      directRelogin: 'Sign in again',
      directStarting: 'Requesting…',
      directOpen: 'Open auth page',
      directCode: 'Device code',
      copy: 'Copy',
      copied: 'Copied',
      directExpires: 'Expires ',
      directPolling: 'Waiting for confirmation…',
      directCancel: 'Cancel',
      directLogout: 'Sign out',
      directConfirmLogout: 'Confirm sign out',
      directLoggingOut: 'Signing out…',
      directLoginFailed: 'Sign-in failed: ',
      directLogoutFailed: 'Sign-out failed: ',
      directCodeExpired: 'Device code expired. Try again.',
      quotaHeading: 'Quota',
      quotaToday: 'Shared daily allowance',
      quotaPromotionSuffix: 'promo',
      quotaRemaining: 'left',
      quotaUsed: 'Used',
      quotaAvailable: 'Available',
      quotaExhausted: 'Exhausted',
      quotaNotAvailable: 'Unavailable',
      quotaUnavailable: 'Quota unavailable',
      quotaReset: 'Resets ',
      quotaTokens: 'Tokens',
      quotaMessages: 'Messages',
      modelsHeading: 'Models',
      contextShort: 'ctx',
      outputShort: 'out',
      imageBadge: 'Image',
      routeDirect: 'Direct',
      routeRelay: 'Relay',
      museClientOnlyHint: 'Muse is only available while the FreeCode desktop app is running (hybrid mode enables automatically).',
      museHybridHint: 'Muse is routed via the desktop relay and is only available while the FreeCode desktop app is running.',
      museRelayHint: 'Muse is only available while the FreeCode desktop app is running.',
      launchDesktop: 'Launch desktop',
      launchingDesktop: 'Launching…',
      launchFailed: 'Launch failed: ',
      launchTimeout: 'Desktop app launched, but the relay is not ready yet. Ensure you are signed in and refresh.',
      testNoText: 'Empty reply',
      testOk: 'OK',
      testFailed: 'Test failed: ',
      statusFailed: 'Refresh failed: ',
      errorNotReady: 'Not ready yet',
      errorTestInProgress: 'Another test is running',
      errorTimeout: 'Request timed out',
      errorModelNotFound: 'Model not in catalog',
      errorInvalidRequest: 'Invalid request',
      errorRequestFailed: 'Plugin endpoint unreachable',
      errorGeneric: 'Unknown error',
      technicalCode: 'Code',
    };

    const css = `
      .fcc-trigger { display: inline-flex; align-items: center; gap: 6px; border: 0; font: inherit; font-size: 12px; padding: 5px 8px; max-width: min(210px, 34vw); color: var(--dsw-alias-label-secondary); background: transparent; cursor: pointer; border-radius: 8px; white-space: nowrap; transition: background-color 140ms ease, color 140ms ease; }
      .fcc-trigger:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-trigger:focus-visible, .fcc-button:focus-visible, .fcc-icon-btn:focus-visible, .fcc-code-box:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .fcc-trigger-text { overflow: hidden; text-overflow: ellipsis; }
      .fcc-mark { flex: none; display: block; }
      .fcc-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dsw-alias-state-idle-primary); }
      .fcc-dot.is-ready { background: var(--dsw-alias-state-success-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent); }
      .fcc-dot.is-warn { background: var(--dsw-alias-state-warn-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent); }
      .fcc-dot.is-error { background: var(--dsw-alias-state-error-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent); }
      .fcc-dialog { box-sizing: border-box; padding: 0; width: min(460px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; overscroll-behavior: contain; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; font: inherit; font-size: 13px; line-height: 1.45; box-shadow: 0 18px 48px rgb(0 0 0 / 22%); }
      .fcc-dialog::backdrop { background: rgb(0 0 0 / 42%); backdrop-filter: blur(2px); }
      .fcc-shell { padding: clamp(16px, 3.5vw, 20px); display: grid; gap: 14px; }
      .fcc-dialog h2, .fcc-dialog h3, .fcc-dialog p { margin: 0; }
      .fcc-dialog h2 { font-size: 15px; line-height: 1.25; font-weight: 650; }
      .fcc-dialog h3 { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
      .fcc-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .fcc-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .fcc-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
      .fcc-head-actions { display: flex; align-items: center; gap: 6px; flex: none; }
      .fcc-pill { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 500; line-height: 1.3; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); border: 1px solid var(--dsw-alias-border-l1); white-space: nowrap; }
      .fcc-pill.is-ready { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 26%, transparent); }
      .fcc-pill.is-warn { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, transparent); }
      .fcc-pill.is-error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, transparent); }
      .fcc-icon-btn { width: 28px; height: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 18px; line-height: 1; cursor: pointer; transition: background-color 140ms ease, color 140ms ease; }
      .fcc-icon-btn:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-card { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 13px; display: grid; gap: 11px; background: var(--dsw-alias-bg-layer-2); }
      .fcc-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0; }
      .fcc-account-list { display: grid; gap: 8px; }
      .fcc-account-row { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 9px 10px; display: grid; gap: 7px; background: var(--dsw-alias-bg-layer-1); }
      .fcc-account-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; min-width: 0; }
      .fcc-account-name { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
      .fcc-account-group { display: grid; gap: 7px; }
      .fcc-account-group + .fcc-account-group { margin-top: 4px; }
      .fcc-statusline { display: flex; align-items: center; gap: 9px; font-size: 14px; font-weight: 650; min-width: 0; }
      .fcc-meta-right { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 55%; }
      .fcc-code-badge { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; padding: 2px 6px; border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); white-space: nowrap; }
      .fcc-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .fcc-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
      .fcc-actions-end { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; }
      .fcc-button { font: inherit; font-size: 12px; font-weight: 500; line-height: 1.2; cursor: pointer; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); padding: 6px 11px; transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease; white-space: nowrap; }
      .fcc-button:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-button:disabled { opacity: .48; cursor: default; }
      .fcc-button-sm { font-size: 11px; padding: 4px 9px; border-radius: 7px; }
      .fcc-button-primary { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); color: var(--dsw-alias-brand-primary); font-weight: 600; }
      .fcc-button-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 62%, transparent); }
      .fcc-button-danger { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); color: var(--dsw-alias-state-error-primary); font-weight: 600; }
      .fcc-button-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 19%, transparent); }
      .fcc-button-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); padding: 6px 8px; }
      .fcc-button-ghost:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
      .fcc-link { text-decoration: none; display: inline-flex; align-items: center; }
      .fcc-code-box { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); cursor: pointer; transition: border-color 140ms ease; }
      .fcc-code-box:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent); }
      .fcc-code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 19px; line-height: 1.25; font-weight: 700; letter-spacing: .12em; user-select: all; overflow-wrap: anywhere; }
      .fcc-section { display: grid; gap: 7px; }
      .fcc-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px; }
      .fcc-section-title { display: inline-flex; align-items: center; gap: 6px; }
      .fcc-quota-card { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 12px 13px; display: grid; gap: 9px; background: var(--dsw-alias-bg-layer-2); }
      .fcc-quota-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
      .fcc-quota-label { font-size: 12px; font-weight: 600; }
      .fcc-quota-remaining { font-size: 13px; font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .fcc-quota-remaining.is-off { color: var(--dsw-alias-state-warn-primary); }
      .fcc-quota-track { height: 7px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent); }
      .fcc-quota-fill { height: 100%; border-radius: inherit; background: var(--dsw-alias-brand-primary); transition: width 260ms ease; }
      .fcc-quota-fill.is-off { background: var(--dsw-alias-state-warn-primary); }
      .fcc-quota-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .fcc-models { list-style: none; margin: 0; padding: 0; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
      .fcc-model { padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; transition: background-color 140ms ease; }
      .fcc-model:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 3%, transparent); }
      .fcc-model + .fcc-model { border-top: 1px solid var(--dsw-alias-border-l1); }
      .fcc-model-main { display: grid; gap: 4px; min-width: 0; }
      .fcc-model-name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .fcc-model-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .fcc-model-tag { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 500; color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); border: 1px solid var(--dsw-alias-border-l1); }
      .fcc-model-tag-relay { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent); }
      .fcc-models-note { padding: 0 2px; font-size: 11px; line-height: 1.4; }
      .fcc-models-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 2px; }
      .fcc-model-side { display: inline-flex; align-items: center; gap: 6px; flex: none; }
      .fcc-model-result { font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .fcc-model-result.is-ok { color: var(--dsw-alias-state-success-primary); }
      .fcc-model-result.is-error { color: var(--dsw-alias-state-error-primary); }
      .fcc-banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; border: 1px solid transparent; }
      .fcc-banner.is-ok { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent); }
      .fcc-banner.is-error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent); }
      .fcc-banner-dismiss { border: 0; background: transparent; color: inherit; opacity: .72; cursor: pointer; padding: 0 2px; font: inherit; font-size: 15px; line-height: 1; flex: none; }
      .fcc-banner-dismiss:hover { opacity: 1; }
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
      if (!Number.isFinite(value) || value < 0) return '—';
      try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined).format(value);
      } catch {
        return String(value);
      }
    }

    function formatCompactTokens(value) {
      if (!Number.isFinite(value) || value <= 0) return '—';
      if (value >= 1_000_000) {
        const n = value / 1_048_576;
        const rounded = Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : Number((value / 1_000_000).toFixed(1));
        return `${rounded}M`;
      }
      if (value >= 1_000) {
        const k = value >= 10_000 && value % 1024 === 0 ? value / 1024 : value / 1_000;
        const rounded = Math.abs(k - Math.round(k)) < 0.05 ? Math.round(k) : Number(k.toFixed(1));
        return `${rounded}K`;
      }
      return String(value);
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
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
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

    async function writeClipboard(text) {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          return true;
        } catch {
          // Fallback to legacy selection copy below.
        }
      }
      try {
        const input = document.createElement('textarea');
        input.value = text;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(input);
        return ok;
      } catch {
        return false;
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
      const [modelResults, setModelResults] = useState({});
      const [authState, setAuthState] = useState({ phase: 'idle' });
      const [launchState, setLaunchState] = useState({ phase: 'idle' });
      const [confirmLogoutId, setConfirmLogoutId] = useState(null);
      const [copied, setCopied] = useState(false);
      const dialog = useRef(null);
      const trigger = useRef(null);
      const requests = useRef({});
      const timers = useRef({});
      const titleId = useId();

      function clearUiTimer(name) {
        if (timers.current[name]) {
          window.clearTimeout(timers.current[name]);
          delete timers.current[name];
        }
      }

      function stopLaunchWatch() {
        clearUiTimer('launch');
        requests.current.launch?.abort();
        delete requests.current.launch;
      }

      async function fetchStatus({ manual = false, force = false } = {}) {
        if (manual) setRefreshing(true);
        requests.current.status?.abort();
        const controller = new AbortController();
        requests.current.status = controller;
        try {
          const data = await api(force ? '/status?force=1' : '/status', { signal: controller.signal });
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
        fetchStatus({ manual: false, force: false });
        const timer = window.setInterval(() => fetchStatus({ manual: false, force: false }), 15_000);
        const onVisibility = () => {
          if (document.visibilityState === 'visible') fetchStatus({ manual: false, force: false });
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
          window.clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisibility);
          clearUiTimer('copy');
          clearUiTimer('logout');
          stopLaunchWatch();
          requests.current.status?.abort();
          requests.current.test?.abort();
        };
      }, []);

      useEffect(() => {
        if (status && status.ready !== true) {
          setTestState(null);
          setModelResults({});
        }
      }, [status?.ready]);

      useEffect(() => {
        if (launchState.phase === 'waiting' && status?.relay?.connected === true) {
          stopLaunchWatch();
          setLaunchState({ phase: 'idle' });
        }
      }, [launchState.phase, status?.relay?.connected]);

      const accounts = Array.isArray(status?.accounts) ? status.accounts : [];
      const pendingAccount = accounts.find(account => account.pending && typeof account.pending === 'object');
      const pendingAuth = pendingAccount?.pending;
      const pendingCode = pendingAuth?.userCode;
      const pendingAccountId = pendingAccount?.accountId;

      useEffect(() => {
        if (!pendingCode) return undefined;
        let stopped = false;
        let timer;
        const schedule = (ms) => {
          if (!stopped) timer = window.setTimeout(tick, ms);
        };
        async function tick() {
          try {
            const result = await api('/auth/poll', { method: 'POST', body: { accountId: pendingAccountId }, timeout: 25_000 });
            if (stopped) return;
            if (result.status === 'signed_in') {
              setStatus(prev => prev ? {
                ...prev,
                accounts: (prev.accounts || []).map(account => account.accountId === pendingAccountId ? { ...account, pending: undefined } : account),
              } : prev);
              setAuthState({ phase: 'idle' });
              fetchStatus({ manual: false, force: true });
              return;
            }
            if (result.status === 'pending') {
              schedule(Math.max(2, Number(result.interval) || 5) * 1000);
              return;
            }
            setStatus(prev => prev ? {
              ...prev,
              accounts: (prev.accounts || []).map(account => account.accountId === pendingAccountId ? { ...account, pending: undefined } : account),
            } : prev);
            setAuthState({
              phase: 'error',
              message: result.status === 'expired'
                ? t('directCodeExpired')
                : `${t('directLoginFailed')}${typeof result.code === 'string' ? result.code : 'unknown'}`,
            });
            fetchStatus({ manual: false, force: false });
          } catch {
            schedule(5_000);
          }
        }
        schedule(Math.max(2, Number(pendingAuth?.interval) || 5) * 1000);
        return () => {
          stopped = true;
          if (timer) window.clearTimeout(timer);
        };
      }, [pendingCode, pendingAccountId]);

      async function copyCode() {
        if (!pendingCode) return;
        const ok = await writeClipboard(pendingCode);
        if (!ok) return;
        setCopied(true);
        clearUiTimer('copy');
        timers.current.copy = window.setTimeout(() => setCopied(false), 2_000);
      }

      function requestLogoutConfirm(accountId) {
        setConfirmLogoutId(accountId);
        clearUiTimer('logout');
        timers.current.logout = window.setTimeout(() => setConfirmLogoutId(null), 4_000);
      }

      function cancelLogoutConfirm() {
        clearUiTimer('logout');
        setConfirmLogoutId(null);
      }

      async function runTest(modelId, providerId) {
        const active = Array.isArray(status?.accounts) ? status.accounts.filter(account => account.active) : [];
        const chosen = active.find(account => account.selected) || active[0];
        const available = chosen && Array.isArray(status?.models)
          ? status.models.map(model => ({
              ...model,
              provider: 'freecode',
              ...(model.transport === 'relay' ? {} : { accountName: chosen.displayName }),
            }))
          : [];
        const relayModels = available.length === 0 ? (Array.isArray(status?.models) ? status.models.map(model => ({ ...model, provider: 'freecode' })) : []) : [];
        const models = available.length > 0 ? available : relayModels;
        if (!status?.ready || !models.length) return;
        const target = models.find(item => item.id === modelId && (!providerId || item.provider === providerId)) || models[0];
        const resultKey = `${target.provider}:${target.id}`;
        const modelName = target.accountName ? `${target.name || target.id} · ${target.accountName}` : (target.name || target.id);
        requests.current.test?.abort();
        const controller = new AbortController();
        requests.current.test = controller;
        setTestState({ phase: 'pending', modelId: target.id, providerId: target.provider, modelKey: resultKey, modelName });
        try {
          const result = await api('/test', {
            method: 'POST',
            body: { model: target.id, provider: target.provider },
            signal: controller.signal,
            timeout: 85_000,
          });
          if (requests.current.test === controller) {
            const reply = typeof result.text === 'string' && result.text.trim() ? result.text.trim() : t('testNoText');
            const latencyMs = Number.isFinite(result.latencyMs) ? result.latencyMs : null;
            setModelResults(prev => ({ ...prev, [resultKey]: { ok: true, latencyMs, text: reply } }));
            setTestState({ phase: 'ok', modelId: target.id, providerId: target.provider, modelKey: resultKey, modelName, text: reply, latencyMs });
            fetchStatus({ manual: false, force: true });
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
            setModelResults(prev => ({ ...prev, [resultKey]: { ok: false, latencyMs: null, text: detail } }));
            setTestState({ phase: 'error', modelId: target.id, providerId: target.provider, modelKey: resultKey, modelName, text: detail, latencyMs: null });
          }
        } finally {
          if (requests.current.test === controller) delete requests.current.test;
        }
      }

      async function startLogin(accountId) {
        if (authState.phase === 'starting') return;
        setAuthState({ phase: 'starting', targetId: accountId });
        try {
          const result = await api('/auth/start', {
            method: 'POST',
            body: accountId ? { accountId } : undefined,
            timeout: 30_000,
          });
          if (result.status === 'signed_in') {
            setAuthState({ phase: 'idle' });
            await fetchStatus({ manual: false, force: true });
            return;
          }
          setAuthState({ phase: 'idle' });
          fetchStatus({ manual: false, force: true });
        } catch (error) {
          setAuthState({ phase: 'error', message: `${t('directLoginFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}` });
        }
      }

      async function cancelLogin(accountId = pendingAccountId) {
        clearUiTimer('copy');
        setCopied(false);
        try {
          await api('/auth/cancel', { method: 'POST', body: { accountId }, timeout: 10_000 });
        } catch {
          // Local pending code also expires on its own.
        }
        setStatus(prev => prev ? {
          ...prev,
          accounts: (prev.accounts || []).map(account => account.accountId === accountId ? { ...account, pending: undefined } : account),
        } : prev);
        setAuthState({ phase: 'idle' });
        fetchStatus({ manual: false, force: false });
      }

      async function logoutDirect(accountId) {
        if (authState.phase === 'signing_out') return;
        clearUiTimer('logout');
        setConfirmLogoutId(null);
        setAuthState({ phase: 'signing_out', targetId: accountId });
        try {
          await api('/auth/logout', { method: 'POST', body: { accountId }, timeout: 15_000 });
          setAuthState({ phase: 'idle' });
          setTestState(null);
          setModelResults({});
          await fetchStatus({ manual: false, force: true });
        } catch (error) {
          setAuthState({ phase: 'error', message: `${t('directLogoutFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}` });
        }
      }

      async function selectAccount(accountId) {
        if (authState.phase === 'selecting' || authState.phase === 'starting' || authState.phase === 'signing_out') return;
        setAuthState({ phase: 'selecting', targetId: accountId });
        try {
          await api('/auth/select', { method: 'POST', body: { accountId }, timeout: 15_000 });
          setAuthState({ phase: 'idle' });
          setTestState(null);
          setModelResults({});
          await fetchStatus({ manual: false, force: true });
        } catch (error) {
          setAuthState({ phase: 'error', message: `${t('accountSelectFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}` });
        }
      }

      async function launchDesktop() {
        if (launchState.phase === 'launching' || launchState.phase === 'waiting') return;
        stopLaunchWatch();
        setLaunchState({ phase: 'launching' });
        try {
          await api('/desktop/launch', { method: 'POST', timeout: 15_000 });
          setLaunchState({ phase: 'waiting' });
          let attempts = 0;
          const poll = async () => {
            attempts += 1;
            const controller = new AbortController();
            requests.current.launch = controller;
            try {
              const data = await api('/status', { signal: controller.signal });
              if (requests.current.launch !== controller) return;
              delete requests.current.launch;
              setStatus(data);
              setLoadError(null);
              if (data?.relay?.connected === true) {
                setLaunchState({ phase: 'idle' });
                return;
              }
            } catch (error) {
              if (error?.name === 'AbortError' || requests.current.launch !== controller) return;
              delete requests.current.launch;
            }
            if (attempts >= 10) {
              setLaunchState({ phase: 'error', message: t('launchTimeout') });
              return;
            }
            timers.current.launch = window.setTimeout(poll, 1_500);
          };
          timers.current.launch = window.setTimeout(poll, 1_500);
        } catch (error) {
          setLaunchState({
            phase: 'error',
            message: `${t('launchFailed')}${typeof error?.code === 'string' ? error.code : 'request_failed'}`,
          });
        }
      }

      const ready = status?.ready === true;
      const hybridMode = ready && status?.mode === 'hybrid';
      const launchingDesktop = launchState.phase === 'launching' || launchState.phase === 'waiting';
      const canLaunchDesktop = status?.desktop?.canLaunch === true;
      const activeAccounts = accounts.filter(account => account.active === true);
      const expiredAccounts = accounts.filter(account => account.needsLogin === true && account.active !== true);
      const directMode = activeAccounts.length > 0;
      const directActive = directMode;
      const selectedAccount = activeAccounts.find(account => account.selected === true) || activeAccounts[0] || null;
      const discovered = status?.relay?.discovered === true;
      const models = directMode
        ? (Array.isArray(status?.models) ? status.models : []).map(model => ({
            ...model,
            provider: model.provider || 'freecode',
            ...(model.transport === 'relay' ? {} : {
              accountId: selectedAccount?.accountId,
              accountName: selectedAccount?.displayName,
            }),
          }))
        : (Array.isArray(status?.models) ? status.models.map(model => ({ ...model, provider: 'freecode' })) : []);
      const quota = status?.quota?.ok === true ? status.quota : null;
      const relayPromotion = quota?.promotion && typeof quota.promotion === 'object' ? quota.promotion : null;
      const promotion = relayPromotion;
      const quotaObserved = quota ? formatClock(quota.observedAt) : null;
      const promotionUsed = promotion && Number.isFinite(promotion.usedRatio) ? Math.max(0, promotion.usedRatio) : null;
      const promotionRemaining = promotion && Number.isFinite(promotion.remainingRatio)
        ? Math.max(0, promotion.remainingRatio)
        : promotionUsed === null ? null : Math.max(0, 1 - promotionUsed);
      const promotionOk = Boolean(promotion) && promotion.available !== false && (promotionRemaining === null || promotionRemaining > 0);
      const promotionBar = promotionUsed === null ? 0 : Math.min(100, Math.max(0, promotionUsed * 100));
      const promotionReset = promotion?.resetsAt ? formatReset(promotion.resetsAt) : null;
      const directRemainders = [selectedAccount].filter(Boolean).map(account => {
        const today = account.usage?.today && typeof account.usage.today === 'object' ? account.usage.today : {};
        if (Number.isFinite(today.remainingRatio)) return Math.max(0, Math.min(1, today.remainingRatio));
        if (Number.isFinite(today.usedRatio)) return Math.max(0, 1 - today.usedRatio);
        return null;
      }).filter(Number.isFinite);
      const activeQuotaRatio = directMode
        ? (directRemainders.length > 0 ? Math.min(...directRemainders) : null)
        : promotionRemaining;
      const relayHost = status?.relay?.origin ? status.relay.origin.replace(/^https?:\/\//, '') : '';

      const isMissingConfig = status?.configError === 'config_not_found'
        || (status?.configError === 'config_unreadable' && !discovered);
      const hasRealConfigError = Boolean(status?.configError) && !isMissingConfig;

      function configErrorMessage(code) {
        if (code === 'invalid_config_json' || code === 'invalid_config') return t('configInvalid');
        if (code === 'no_models') return t('configNoModels');
        return t('configUnsupported');
      }

      let dotClass = '';
      let pillClass = '';
      let summary = t('checking');
      let modeLabel = t('modeOffline');
      let statusTitle = t('checking');
      let statusHint = '';
      let statusDetail = null;

      if (pendingCode) {
        dotClass = 'is-warn';
        pillClass = 'is-warn';
        summary = t('directPending');
        modeLabel = ready ? (hybridMode ? t('modeHybrid') : directMode ? t('modeDirect') : t('modeRelay')) : t('directPending');
        statusTitle = t('directPendingTitle');
      } else if (status) {
        if (hybridMode) {
          dotClass = 'is-ready';
          pillClass = 'is-ready';
          summary = t('connected');
          modeLabel = t('modeHybrid');
          statusTitle = t('hybridReadyTitle');
        } else if (directMode) {
          dotClass = 'is-ready';
          pillClass = 'is-ready';
          summary = t('connected');
          modeLabel = t('modeDirect');
          statusTitle = t('directReadyTitle');
        } else if (ready) {
          dotClass = 'is-ready';
          pillClass = 'is-ready';
          summary = t('connected');
          modeLabel = t('modeRelay');
          statusTitle = t('connectedTitle');
        } else if (status.mode === 'direct' || status.mode === 'hybrid') {
          dotClass = 'is-error';
          pillClass = 'is-error';
          summary = t('notReady');
          statusTitle = t('directRegistrationTitle');
          statusHint = t('registrationHint');
          statusDetail = typeof status.error === 'string' ? status.error : null;
        } else if (hasRealConfigError) {
          dotClass = 'is-error';
          pillClass = 'is-error';
          summary = t('configError');
          statusTitle = t('configErrorTitle');
          statusHint = configErrorMessage(status.configError);
          statusDetail = status.configError;
        } else if (expiredAccounts.length > 0) {
          dotClass = 'is-warn';
          pillClass = 'is-warn';
          summary = t('directExpired');
          statusTitle = t('directExpiredTitle');
          statusHint = t('directExpiredHint');
        } else if (!status.registered && discovered) {
          dotClass = 'is-error';
          pillClass = 'is-error';
          summary = t('notReady');
          statusTitle = t('registrationTitle');
          statusHint = t('registrationHint');
          statusDetail = typeof status.error === 'string' ? status.error : null;
        } else if (status.error === 'relay_auth_rejected' || (status.relay?.reachable && status.relay?.authenticated === false)) {
          dotClass = 'is-warn';
          pillClass = 'is-warn';
          summary = t('authError');
          statusTitle = t('authErrorTitle');
          statusHint = t('authErrorHint');
          statusDetail = 'relay_auth_rejected';
        } else if (status.registered && discovered) {
          dotClass = 'is-warn';
          pillClass = 'is-warn';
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
        pillClass = 'is-error';
        summary = t('unavailable');
        statusTitle = t('statusUnavailableTitle');
        statusHint = t('statusUnavailableHint');
        statusDetail = loadError;
      }

      const quotaTooltip = ready && activeQuotaRatio !== null ? ` · ${t('quotaRemaining')} ${formatPercent(activeQuotaRatio)}` : '';
      const tooltip = ready
        ? `${t('brand')} · ${modeLabel} (${models.length})${quotaTooltip}`
        : `${t('brand')} · ${summary}`;

      function open() {
        setLoadError(null);
        dialog.current?.showModal();
        fetchStatus({ manual: false, force: false });
      }

      function close() {
        dialog.current?.close();
      }

      function connectionCard() {
        const starting = authState.phase === 'starting';
        const signingOut = authState.phase === 'signing_out';
        const selecting = authState.phase === 'selecting';
        const accountBusy = starting || signingOut || selecting;
        const testingAny = testState?.phase === 'pending';

        let rightMeta = null;
        if (!pendingCode && !directMode && ready && relayHost) {
          rightMeta = h('span', { className: 'fcc-meta-right', title: status.relay.origin }, relayHost);
        } else if (!pendingCode && statusDetail) {
          rightMeta = h('span', { className: 'fcc-code-badge' }, statusDetail);
        }

        let body;
        if (pendingCode) {
          const openUri = pendingAuth.verificationUriComplete || pendingAuth.verificationUri;
          const expiry = formatClock(pendingAuth.expiresAt);
          body = [
            h('button', {
              key: 'code',
              type: 'button',
              className: 'fcc-code-box',
              onClick: copyCode,
              'aria-label': `${t('directCode')} ${pendingCode}`,
            },
            h('span', { className: 'fcc-code' }, pendingCode),
            h('span', { className: 'fcc-button fcc-button-sm' }, copied ? t('copied') : t('copy'))),
            h('div', { key: 'actions', className: 'fcc-actions' },
              openUri && h('a', {
                className: 'fcc-button fcc-button-primary fcc-link',
                href: openUri,
                target: '_blank',
                rel: 'noopener noreferrer',
              }, t('directOpen')),
              h('button', { type: 'button', className: 'fcc-button', onClick: () => cancelLogin() }, t('directCancel'))),
            h('p', { key: 'polling', className: 'fcc-muted' },
              `${t('directPolling')}${expiry ? ` · ${t('directExpires')}${expiry}` : ''}`),
          ];
        } else if (accounts.length > 0) {
          const rows = accounts.filter(account => !account.pending).map(account => {
            const active = account.active === true;
            const selected = active && account.selected === true;
            const expired = account.needsLogin === true || account.error === 'session_expired';
            const isStarting = starting && authState.targetId === account.accountId;
            const isSelecting = selecting && authState.targetId === account.accountId;
            const confirming = confirmLogoutId === account.accountId;
            const email = typeof account.account?.email === 'string' ? account.account.email : '';
            const logoutActions = confirming
              ? [
                  h('button', {
                    key: 'confirm',
                    type: 'button',
                    className: 'fcc-button fcc-button-danger fcc-button-sm',
                    disabled: signingOut || selecting,
                    onClick: () => logoutDirect(account.accountId),
                  }, signingOut && authState.targetId === account.accountId ? t('directLoggingOut') : t('directConfirmLogout')),
                  h('button', {
                    key: 'cancel',
                    type: 'button',
                    className: 'fcc-button fcc-button-ghost fcc-button-sm',
                    disabled: signingOut,
                    onClick: cancelLogoutConfirm,
                  }, t('directCancel')),
                ]
              : h('button', {
                  key: 'logout',
                  type: 'button',
                  className: 'fcc-button fcc-button-ghost fcc-button-sm',
                  disabled: accountBusy,
                  onClick: () => requestLogoutConfirm(account.accountId),
                }, signingOut && authState.targetId === account.accountId ? t('directLoggingOut') : t('directLogout'));
            const actions = active
              ? [
                  ...(selected ? [] : [h('button', {
                    key: 'use',
                    type: 'button',
                    className: 'fcc-button fcc-button-primary fcc-button-sm',
                    disabled: accountBusy,
                    onClick: () => selectAccount(account.accountId),
                  }, isSelecting ? t('accountSwitching') : t('useAccount'))]),
                  ...(Array.isArray(logoutActions) ? logoutActions : [logoutActions]),
                ]
              : h('button', {
                  type: 'button',
                  className: 'fcc-button fcc-button-primary fcc-button-sm',
                  disabled: accountBusy,
                  onClick: () => startLogin(account.accountId),
                }, isStarting ? t('directStarting') : t('directRelogin'));
            return h('div', { key: account.accountId, className: 'fcc-account-row', 'data-account-id': account.accountId, 'data-selected': selected ? 'true' : 'false' },
              h('div', { className: 'fcc-account-head' },
                h('div', null,
                  h('div', { className: 'fcc-account-name' }, account.displayName || account.accountId),
                  email && h('div', { className: 'fcc-muted' }, email)),
                h('div', { className: 'fcc-actions' },
                  h('span', { className: `fcc-pill ${selected ? 'is-ready' : active ? '' : 'is-warn'}` },
                    selected ? t('accountInUse') : active ? t('connected') : t('directExpired')))),
              h('div', { className: 'fcc-actions' },
                actions,
                expired && !active && h('span', { className: 'fcc-muted' }, t('directExpiredHint'))));
          });
          body = [
            h('div', { key: 'accounts', className: 'fcc-account-list' }, rows),
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', {
                type: 'button',
                className: 'fcc-button fcc-button-primary',
                disabled: accountBusy || !models.length,
                onClick: () => runTest(models[0]?.id, models[0]?.provider),
              }, testingAny ? t('testing') : t('test')),
              h('button', {
                type: 'button',
                className: 'fcc-button',
                disabled: accountBusy,
                onClick: () => startLogin(),
              }, starting && !authState.targetId ? t('directStarting') : t('addAccount')),
              h('button', {
                type: 'button',
                className: 'fcc-button',
                disabled: refreshing,
                onClick: () => fetchStatus({ manual: true, force: true }),
              }, refreshing ? t('refreshing') : t('refresh'))),
          ];
        } else if (ready) {
          body = [
            h('div', { key: 'actions', className: 'fcc-actions' },
              h('button', {
                type: 'button',
                className: 'fcc-button fcc-button-primary',
                disabled: !models.length || testingAny,
                onClick: () => runTest(models[0]?.id, models[0]?.provider),
              }, testingAny ? t('testing') : t('test')),
              h('button', {
                type: 'button',
                className: 'fcc-button',
                disabled: refreshing,
                onClick: () => fetchStatus({ manual: true, force: true }),
              }, refreshing ? t('refreshing') : t('refresh')),
              h('span', { className: 'fcc-actions-end' },
                h('button', {
                  type: 'button',
                  className: 'fcc-button fcc-button-ghost fcc-button-sm',
                  disabled: starting,
                  onClick: () => startLogin(),
                }, starting ? t('directStarting') : t('directSwitch')))),
          ];
        } else {
          const canLogin = status !== null || !loadError;
          body = [
            statusHint && h('p', { key: 'hint', className: 'fcc-muted' }, statusHint),
            h('div', { key: 'actions', className: 'fcc-actions' },
              canLogin && h('button', {
                type: 'button',
                className: 'fcc-button fcc-button-primary',
                disabled: starting,
                onClick: () => startLogin(),
              }, starting ? t('directStarting') : t('directLogin')),
              (canLaunchDesktop || launchingDesktop) && h('button', {
                type: 'button',
                className: 'fcc-button',
                disabled: launchingDesktop,
                onClick: launchDesktop,
              }, launchingDesktop ? t('launchingDesktop') : t('launchDesktop')),
              h('button', {
                type: 'button',
                className: 'fcc-button',
                disabled: refreshing,
                onClick: () => fetchStatus({ manual: true, force: true }),
              }, refreshing ? t('refreshing') : t('refresh'))),
          ];
        }

        const feedback = [];
        if (!pendingCode) {
          for (const account of activeAccounts) {
            if (!account.remoteError) continue;
            feedback.push(h('div', { key: `remote-err-${account.accountId}`, className: 'fcc-banner is-error', role: 'alert' },
              h('span', null, `${account.displayName} · ${t('technicalCode')} · ${account.remoteError}`)));
          }
        }
        if (launchState.phase === 'error' && launchState.message) {
          feedback.push(h('div', { key: 'launch-err', className: 'fcc-banner is-error', role: 'alert' },
            h('span', null, launchState.message),
            h('button', {
              type: 'button', className: 'fcc-banner-dismiss', 'aria-label': t('dismiss'), onClick: () => setLaunchState({ phase: 'idle' }),
            }, '×')));
        }
        if (authState.phase === 'error' && authState.message) {
          feedback.push(h('div', { key: 'auth-err', className: 'fcc-banner is-error', role: 'alert' },
            h('span', null, authState.message),
            h('button', {
              type: 'button', className: 'fcc-banner-dismiss', 'aria-label': t('dismiss'), onClick: () => setAuthState({ phase: 'idle' }),
            }, '×')));
        }
        if (loadError && status) {
          feedback.push(h('div', { key: 'load-err', className: 'fcc-banner is-error', role: 'alert' },
            h('span', null, `${t('statusFailed')}${loadError}`)));
        }
        if (testState && testState.phase !== 'pending') {
          const seconds = Number.isFinite(testState.latencyMs) ? ` · ${(testState.latencyMs / 1000).toFixed(1)}s` : '';
          const message = testState.phase === 'ok'
            ? `${testState.modelName}: ${testState.text}${seconds}`
            : `${t('testFailed')}${testState.modelName} — ${testState.text}`;
          feedback.push(h('div', {
            key: 'test-res',
            className: `fcc-banner ${testState.phase === 'ok' ? 'is-ok' : 'is-error'}`,
            role: 'status',
          },
          h('span', null, message),
          h('button', {
            type: 'button', className: 'fcc-banner-dismiss', 'aria-label': t('dismiss'), onClick: () => setTestState(null),
          }, '×')));
        }

        return h('section', { className: 'fcc-card', 'aria-label': t('statusHeading') },
          h('div', { className: 'fcc-card-head' },
            h('div', { className: 'fcc-statusline' },
              h('span', { className: `fcc-dot ${dotClass}` }),
              h('span', null, statusTitle)),
            rightMeta),
          ...body,
          ...feedback);
      }

      function quotaSection() {
        if (directMode) {
          const groups = activeAccounts.map(account => {
            const cards = [];
            const accountPromotion = account.promotion && typeof account.promotion === 'object'
              ? account.promotion
              : account.astraPromotion && typeof account.astraPromotion === 'object'
                ? account.astraPromotion
                : null;
            if (accountPromotion) {
              const used = Number.isFinite(accountPromotion.usedRatio) ? Math.max(0, accountPromotion.usedRatio) : null;
              const remaining = Number.isFinite(accountPromotion.remainingRatio)
                ? Math.max(0, Math.min(1, accountPromotion.remainingRatio))
                : used === null ? null : Math.max(0, 1 - used);
              const ok = accountPromotion.available !== false && (remaining === null || remaining > 0);
              const bar = used === null ? 0 : Math.min(100, Math.max(0, used * 100));
              const reset = accountPromotion.resetsAt ? formatReset(accountPromotion.resetsAt) : null;
              cards.push(h('div', { key: 'promotion', className: 'fcc-quota-card' },
                h('div', { className: 'fcc-quota-top' },
                  h('span', { className: 'fcc-quota-label' }, `${accountPromotion.label || accountPromotion.model} · ${t('quotaPromotionSuffix')}`),
                  h('span', { className: `fcc-quota-remaining ${ok ? '' : 'is-off'}` },
                    `${t('quotaRemaining')} ${formatPercent(remaining)}`)),
                h('div', {
                  className: 'fcc-quota-track',
                  role: 'progressbar',
                  'aria-label': `${accountPromotion.label || accountPromotion.model} ${t('quotaUsed')}`,
                  'aria-valuemin': 0,
                  'aria-valuemax': 100,
                  ...(used === null ? {} : { 'aria-valuenow': Math.round(Math.min(1, used) * 100) }),
                }, h('div', { className: `fcc-quota-fill ${ok ? '' : 'is-off'}`, style: { width: `${bar}%` } })),
                h('div', { className: 'fcc-quota-meta' },
                  h('span', null, `${t('quotaUsed')} ${formatPercent(used)}`),
                  !ok && h('span', null, remaining === 0 ? t('quotaExhausted') : t('quotaNotAvailable')),
                  reset && h('span', null, `${t('quotaReset')}${reset}`))));
            }
            const usage = account.usage && typeof account.usage === 'object' ? account.usage : null;
            if (usage) {
              const today = usage.today && typeof usage.today === 'object' ? usage.today : {};
              const totals = usage.totals && typeof usage.totals === 'object' ? usage.totals : {};
              const used = Number.isFinite(today.usedRatio) ? Math.max(0, today.usedRatio) : null;
              const remaining = Number.isFinite(today.remainingRatio)
                ? Math.max(0, Math.min(1, today.remainingRatio))
                : used === null ? null : Math.max(0, 1 - used);
              const available = remaining === null || remaining > 0;
              const warn = !available || (remaining !== null && remaining <= 0.15);
              const bar = used === null ? 0 : Math.min(100, Math.max(0, used * 100));
              const reset = today.resetsAt ? formatReset(today.resetsAt) : null;
              cards.push(h('div', { key: 'today', className: 'fcc-quota-card' },
                h('div', { className: 'fcc-quota-top' },
                  h('span', { className: 'fcc-quota-label' }, t('quotaToday')),
                  h('span', { className: `fcc-quota-remaining ${warn ? 'is-off' : ''}` },
                    `${t('quotaRemaining')} ${formatPercent(remaining)}`)),
                h('div', {
                  className: 'fcc-quota-track',
                  role: 'progressbar',
                  'aria-label': `${t('quotaToday')} ${t('quotaUsed')}`,
                  'aria-valuemin': 0,
                  'aria-valuemax': 100,
                  ...(used === null ? {} : { 'aria-valuenow': Math.round(Math.min(1, used) * 100) }),
                }, h('div', { className: `fcc-quota-fill ${warn ? 'is-off' : ''}`, style: { width: `${bar}%` } })),
                h('div', { className: 'fcc-quota-meta' },
                  h('span', null, `${t('quotaUsed')} ${formatPercent(used)}`),
                  !available && h('span', null, t('quotaExhausted')),
                  reset && h('span', null, `${t('quotaReset')}${reset}`),
                  Number.isFinite(totals.tokens) && h('span', null, `${t('quotaTokens')} ${formatCount(totals.tokens)}`),
                  Number.isFinite(totals.messages) && h('span', null, `${t('quotaMessages')} ${formatCount(totals.messages)}`))));
            }
            const observed = account.usageFetchedAt ? formatClock(account.usageFetchedAt) : null;
            return h('div', { key: account.accountId, className: 'fcc-account-group', 'data-account-id': account.accountId, 'data-selected': account.selected === true ? 'true' : 'false' },
              h('div', { className: 'fcc-section-head' },
                h('div', { className: 'fcc-actions' },
                  h('h3', null, account.displayName || account.accountId),
                  account.selected === true && h('span', { className: 'fcc-pill is-ready' }, t('accountInUse'))),
                observed && h('span', { className: 'fcc-muted' }, observed)),
              cards.length > 0 ? cards : h('p', { className: 'fcc-muted' }, t('quotaUnavailable')));
          });
          return h('section', { className: 'fcc-section', 'aria-label': t('quotaHeading') },
            h('div', { className: 'fcc-section-head' },
              h('h3', null, t('quotaHeading')),
              h('span', { className: 'fcc-pill' }, String(activeAccounts.length))),
            ...groups);
        }
        if (ready && promotion) {
          return h('section', { className: 'fcc-section', 'aria-label': t('quotaHeading') },
            h('div', { className: 'fcc-section-head' },
              h('h3', null, t('quotaHeading')),
              quotaObserved && h('span', { className: 'fcc-muted' }, quotaObserved)),
            h('div', { className: 'fcc-quota-card' },
              h('div', { className: 'fcc-quota-top' },
                h('span', { className: 'fcc-quota-label' }, `${promotion.label || promotion.model} · ${t('quotaPromotionSuffix')}`),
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
                !promotionOk && h('span', null, promotionRemaining === 0 ? t('quotaExhausted') : t('quotaNotAvailable')),
                promotionReset && h('span', null, `${t('quotaReset')}${promotionReset}`))));
        }
        return null;
      }

      function modelRow(model) {
        const hasImage = Array.isArray(model.input) && model.input.includes('image');
        const resultKey = `${model.provider || 'freecode'}:${model.id}`;
        const modelQuota = !directMode && promotion && promotion.model === model.id && promotionRemaining !== null
          ? `${t('quotaRemaining')} ${formatPercent(promotionRemaining)}`
          : null;
        const result = modelResults[resultKey];
        const isTestingThis = testState?.phase === 'pending' && testState.modelKey === resultKey;
        const anyTesting = testState?.phase === 'pending';
        return h('li', { key: resultKey, className: 'fcc-model', 'data-model-id': model.id, 'data-provider-id': model.provider || 'freecode' },
          h('div', { className: 'fcc-model-main' },
            h('span', { className: 'fcc-model-name' }, model.name || model.id),
            h('div', { className: 'fcc-model-meta' },
              model.accountName && h('span', { className: 'fcc-model-tag' }, model.accountName),
              h('span', { title: formatCount(model.contextWindow) }, `${formatCompactTokens(model.contextWindow)} ${t('contextShort')}`),
              h('span', { title: formatCount(model.maxTokens) }, `${formatCompactTokens(model.maxTokens)} ${t('outputShort')}`),
              hasImage && h('span', { className: 'fcc-model-tag' }, t('imageBadge')),
              hybridMode && model.transport === 'relay' && h('span', { className: 'fcc-model-tag fcc-model-tag-relay' }, t('routeRelay')),
              hybridMode && model.transport === 'direct' && h('span', { className: 'fcc-model-tag' }, t('routeDirect')),
              modelQuota && h('span', { className: 'fcc-model-tag' }, modelQuota))),
          h('div', { className: 'fcc-model-side' },
            result && h('span', {
              className: `fcc-model-result ${result.ok ? 'is-ok' : 'is-error'}`,
              title: result.text,
            }, result.ok
              ? `✓${Number.isFinite(result.latencyMs) ? ` ${(result.latencyMs / 1000).toFixed(1)}s` : ''}`
              : '!'),
            ready && h('button', {
              type: 'button',
              className: 'fcc-button fcc-button-sm',
              disabled: anyTesting,
              onClick: () => runTest(model.id, model.provider),
            }, isTestingThis ? t('testing') : t('testShort'))));
      }

      const quotaBlock = quotaSection();
      const hasMuse = models.some(model => model.id === 'muse-ember');
      const museNote = hybridMode
        ? t('museHybridHint')
        : directMode && !hasMuse
          ? t('museClientOnlyHint')
          : ready && hasMuse
            ? t('museRelayHint')
            : null;
      const showMuseLaunch = directMode && !hybridMode && !hasMuse && (canLaunchDesktop || launchingDesktop);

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
        h('span', { className: 'fcc-trigger-text' }, ready ? t('brand') : `${t('brand')} · ${summary}`)),
        h('dialog', {
          ref: dialog,
          className: 'fcc-dialog',
          'aria-labelledby': titleId,
          onClick(event) {
            if (event.target === dialog.current) close();
          },
          onClose() {
            clearUiTimer('copy');
            clearUiTimer('logout');
            stopLaunchWatch();
            requests.current.test?.abort();
            setCopied(false);
            setConfirmLogoutId(null);
            setLaunchState({ phase: 'idle' });
            setTestState(null);
            setModelResults({});
            setLoadError(null);
            trigger.current?.focus();
          },
          onKeyDown(event) {
            if (event.key === 'Escape') event.stopPropagation();
          },
        },
        h('div', { className: 'fcc-shell' },
          h('header', { className: 'fcc-head' },
            h('div', { className: 'fcc-title' },
              h(Mark, { size: 26 }),
              h('div', { className: 'fcc-title-row' },
                h('h2', { id: titleId }, t('dialogTitle')),
                h('span', { className: `fcc-pill ${pillClass}` }, modeLabel))),
            h('div', { className: 'fcc-head-actions' },
              h('a', {
                className: 'fcc-button fcc-button-sm fcc-link',
                href: GITHUB_REPO_URL,
                target: '_blank',
                rel: 'noopener noreferrer',
              }, t('starOnGithub')),
              h('button', {
                type: 'button',
                className: 'fcc-icon-btn',
                'aria-label': t('close'),
                title: t('close'),
                onClick: close,
              }, '×'))),
          connectionCard(),
          quotaBlock,
          models.length > 0 && h('section', { className: 'fcc-section', 'aria-label': t('modelsHeading') },
            h('div', { className: 'fcc-section-head' },
              h('div', { className: 'fcc-section-title' },
                h('h3', null, t('modelsHeading')),
                h('span', { className: 'fcc-pill' }, String(models.length)))),
            h('ul', { className: 'fcc-models' }, models.map(modelRow)),
            showMuseLaunch
              ? h('div', { className: 'fcc-models-footer' },
                  museNote && h('p', { className: 'fcc-muted fcc-models-note' }, museNote),
                  h('button', {
                    type: 'button',
                    className: 'fcc-button fcc-button-sm',
                    disabled: launchingDesktop,
                    onClick: launchDesktop,
                  }, launchingDesktop ? t('launchingDesktop') : t('launchDesktop')))
              : museNote && h('p', { className: 'fcc-muted fcc-models-note' }, museNote)))));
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
