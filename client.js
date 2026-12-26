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

    const zh = {
      brand: 'FreeCode',
      dialogTitle: 'FreeCode Connect',
      dialogSubtitle: '本机中继 · 免费模型',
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
      outputLabel: '声明最大输出',
      imageSupport: '声明支持图片',
      textOnly: '未声明图片',
      capabilityNote: '模型名称、上下文/输出与图片能力来自 FreeCode 客户端目录或本插件显示名；200K/32K 是 FreeCode 的统一声明值，未经逐模型实测。',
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
      outputLabel: 'Declared max output',
      imageSupport: 'Declared image input',
      textOnly: 'No declared image input',
      capabilityNote: 'Model names, context/output limits, and image input are declared by the FreeCode catalog or this plugin display name; 200K/32K are FreeCode-wide declared values, not independently benchmarked per model.',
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

      const ready = status?.ready === true;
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
        if (ready) {
          dotClass = 'is-ready';
          summary = t('connected');
          statusTitle = t('connectedTitle');
          statusHint = t('connectedHint');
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
        const modelQuota = promotion && promotion.model === model.id && promotionRemaining !== null
          ? `${t('quotaRemaining')} ${formatPercent(promotionRemaining)}`
          : null;
        return h('li', { key: model.id, className: 'fcc-model', 'data-model-id': model.id },
          h('div', { className: 'fcc-model-top' },
            h('strong', null, model.name || model.id),
            modelQuota && h('span', { className: 'fcc-model-quota' }, modelQuota)),
          h('div', { className: 'fcc-model-meta' },
            h('span', null, `${t('contextLabel')} ${formatCount(model.contextWindow)}`),
            h('span', null, `${t('outputLabel')} ${formatCount(model.maxTokens)}`),
            h('span', null, image)));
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
              h('small', null, t('dialogSubtitle')))),
          h('button', { type: 'button', className: 'fcc-button', onClick: close }, t('close'))),
        h('div', { className: 'fcc-body' },
          h('section', { className: 'fcc-card', 'aria-label': t('statusHeading') },
            h('div', { className: 'fcc-statusline' },
              h('span', { className: `fcc-dot ${dotClass}` }),
              h('span', null, statusTitle)),
            h('p', { className: 'fcc-muted' }, statusHint),
            statusDetail && h('p', { className: 'fcc-muted' }, `${t('technicalCode')} · ${statusDetail}`),
            ready && status?.relay?.origin && h('p', { className: 'fcc-muted' }, `${t('relayLabel')} · ${status.relay.origin}`),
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
          h('section', { className: 'fcc-section', 'aria-label': t('quotaHeading') },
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
              : h('p', { className: 'fcc-muted' }, t('quotaUnavailable'))),
          h('section', { className: 'fcc-section', 'aria-label': t('modelsHeading') },
            h('h3', null, `${t('modelsHeading')}${models.length ? ` (${models.length})` : ''}`),
            models.length
              ? h('ul', { className: 'fcc-models' }, models.map(modelRow))
              : h('p', { className: 'fcc-muted' }, t('modelsEmpty'))),
          h('p', { className: 'fcc-muted' }, t('capabilityNote')),
          h('p', { className: 'fcc-muted' }, t('usageHint')),
          h('p', { className: 'fcc-muted' }, t('privacyNote')))));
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
