# Changelog

## 3.1.1-akira.1

- Fork of [Phoeky/dsh-freecode-connect](https://github.com/Phoeky/dsh-freecode-connect) 3.1.0, maintained at [AkiraNyx/dsh-freecode-connect](https://github.com/AkiraNyx/dsh-freecode-connect). All upstream 3.1.0 features are retained (single `freecode` route, account selection, desktop relay, hybrid Muse supplementation, and the Start client action).
- Retry the device-code request up to three times with an 8-second per-attempt timeout and short backoff, so a transient auth-host connect timeout does not immediately fail the browser login.
- Keep the device code pending across transient poll failures (network errors, timeouts, HTTP 429/5xx) so browser confirmation is not discarded; only fatal OAuth errors end the login.
- Persist the exchanged tokens even when the follow-up `get-session` lookup fails transiently; the account label can be empty without losing access or refresh tokens.
- Add `lib/image-budgets.js` with the complete DSH 0.3.0 profile image fields: `maxRequestImages`, `imageOffloadCountQuantum`, `requestImageBudgetCount`, `maxImageBytes`, plus the existing aggregate/pixel limits.
- Add 3 login-resilience tests and 2 image-budget tests; 52 tests pass. Point the star button, repository metadata and install instructions to the fork; upstream attribution and license are unchanged.

## 3.1.0

- Keep DSH's public provider surface to one `freecode` route: each model is registered once regardless of how many accounts are logged in. The selected account supplies the catalog, credentials and request transport behind that route.
- Add an in-panel **Use this account / 使用此账号** action with **In use / 使用中** indicators on account cards and quota groups. Selection persists in `dsh-freecode-connect/direct-selected-account` across plugin reloads and DSH restarts.
- Model rows now reflect only the selected account's catalog and carry that account's name; connection tests run through the same selected-account route. Switching clears stale per-model test results.
- Logging out the selected account falls back to another active account; the relay takes over `freecode` only when no direct account is usable.
- Fix PiAiAdapter profile registration: flatten each builder's route-to-profile map so the adapter receives provider metadata and models instead of an empty nested Map.
- Fix additional-account credential addresses to use DSH's single-slash `<scope>/<id>` format (`direct-account-<id>` and `direct-tool-aliases-<id>`). Version 3.0.0 wrote a second slash, which made `listRecords()` reject the store and hid all additional accounts after reload.
- Automatically migrate legacy two-slash direct-account and tool-alias records to valid addresses without logging or changing their secrets. The live upgrade restored all saved accounts and kept them active.
- Add hybrid routing when both a selected browser account and an authenticated local desktop relay are available: the selected account's direct models (DeepSeek, Helium) keep using DPoP, while relay-only models such as Muse Ember are supplemented once into the same `freecode` provider and sent to the loopback relay. Per-model `baseUrl` overrides keep credentials separated, and the mode reacts to relay startup, restart, and disconnect.
- Add a Windows **Start client / 启动客户端** action for hybrid/Muse use. The host-only launcher accepts no caller path or arguments, probes only `%LOCALAPPDATA%\Programs\freecode\freecode.exe`, avoids double-launching a running process, and prepares a safe child environment for proxy users.
- Document hybrid routing, per-transport model ownership, and desktop-launch boundaries in the README. 47 tests pass, including hybrid profile lifecycle and desktop launcher coverage.
- Verified live against DSH: saved browser accounts restored after migration, one `freecode` provider with one copy of each selected-account model, and in-panel account selection persisted across reload.

## 3.0.0

- Add multi-account browser direct mode: log in multiple FreeCode accounts through the device flow and keep each account active independently.
- Preserve the original account as the primary `freecode` route; each additional account receives a stable independent route `freecode-<8hex>` and display name `FreeCode · <account> (<id>)`.
- Isolate every account's credentials, DPoP key, rotating refresh token, installation identity, funded-model catalog, tool-signature alias table, and usage refresh state.
- Discover saved additional accounts from the DSH credential store across plugin reloads and DSH restarts.
- Render each active account as its own quota group with independent **Gemini Helium promotion** and **shared daily allowance** bars, reset times, token/message totals, and refresh timestamp.
- Add **Add account / 添加账号** to the status dialog; device-code polling, cancellation, and logout now carry the target account id. Logout requires per-account confirmation and removes only that account's direct/tool-alias records.
- Run per-model connection tests against the selected account's provider route; model rows show their owning account and test results are keyed by `provider:model`.
- Keep the desktop relay as fallback on the primary `freecode` route only while the primary browser account is inactive; additional accounts never share credentials or routes.
- Add unit coverage for two independent accounts, distinct JWK/tokens/catalogs/quotas, discovery after reload, individual logout isolation, multi-route registration, and relay fallback. 40 tests pass.

## 2.2.0

- Ship the optimized status-dialog UI: cleaner visual hierarchy and compact model rows, per-model connection tests, device-code copy feedback, backdrop-click dismissal, and confirmation before direct-mode logout.
- Remove verbose disclaimer text from the dialog while keeping the measured-context and quota information visible.
- Manual refresh now calls `/api/freecode/status?force=1`, bypassing the direct usage stale window so account quotas update immediately.
- Direct mode now shows **two independent quota bars** like FreeCode's account panel: **Gemini Helium promotion quota** from the funded-models `promotion` / `astraPromotion` data, plus the **shared daily allowance** and token/message totals from account usage.
- Normalize promotional quota fields safely (`model`, `label`, `usedRatio`, `remainingRatio`, `available`, `resetsAt`) and expose them only as status metadata.
- Update English/Chinese quota labels (`Shared daily allowance` / `共享每日额度`) and documentation; 38 tests pass.

## 2.1.0

- Measure live upstream context windows instead of trusting FreeCode's uniform 200K catalog declaration.
- Register DeepSeek Flash 1214 (`free`) and Gemini Helium (`gemini-neon`) with a measured **1,048,576-token** context window in both direct and relay modes.
- DeepSeek accepted 1,048,569 input + 7 output tokens (= 1,048,576) and rejected 1,048,576 input tokens as too large; Gemini accepted 1,048,566 input tokens and rejected 1,048,586 near the same 1 Mi boundary.
- Keep Muse Ember's catalog-declared context and all models' output/image declarations conservative because they were not independently measured in this round.
- Label measured contexts as **实测上下文 / Measured context** in the status dialog; update capability notes and documentation with the probe evidence.
- Add a **去 GitHub 点 ⭐ / Star on GitHub ⭐** button to the status dialog header, linking to the project repository with `noopener noreferrer`.

## 2.0.1

- Fix direct-mode tool continuation after Gemini tool results: upstream encodes `thought_signature` inside very long `freecode_vertex_…` tool-use IDs, which pi-ai's 64-character Anthropic ID normalization truncated before replay.
- Rewrite upstream SSE `content_block_start` tool IDs to short DSH-visible aliases and restore the full original IDs on both `tool_use.id` and `tool_result.tool_use_id` before sending the next request.
- Persist the alias mapping in the DSH credential record `dsh-freecode-connect/direct-tool-aliases` so tool replay survives plugin reloads and DSH restarts; logout removes it.
- Recover existing sessions that already contain unrecoverable truncated vertex IDs by omitting only those legacy tool-use/tool-result pairs while preserving the surrounding text conversation.
- Verified on the reported session: multiple live tool rounds (search, read, shell check, presentation) completed and produced a final answer; a transient upstream 429 was retried by DSH normally.

## 2.0.0

- Add optional client-free **browser direct mode** using FreeCode's OAuth device authorization flow for the public `freecode-cli` client and P-256 DPoP request proofs.
- Store access token, rotating refresh token, DPoP private key, account label, and stable installation identity only in the DSH credential record `dsh-freecode-connect/direct`; expose only status metadata to the UI.
- Serialize refresh-token rotation through the credentials service's exclusive read-modify-write path, retry inference once after a 401 refresh, and register the device on `device_verification_required`.
- Add direct-mode funded catalog sync, native Anthropic Messages streaming and tool calls, and account usage preview (`today.usedRatio`, reset time, total tokens/messages).
- Add browser login, device-code polling, cancel, logout, persistence across reloads, and automatic fallback to the last-good desktop relay.
- Keep the desktop relay as the default zero-login mode; direct mode wins only while a browser credential is active.
- Include MIT-licensed DPoP, device-flow, and machine-identity helpers adapted from FreeCode2API's magpie plugin with attribution.
- Direct catalog availability follows the account: on the live test account the browser catalog offered DeepSeek and Helium, while Muse was omitted and rejected by upstream as `unsupported_model_route`; relay mode still listed Muse from the desktop catalog.

## 1.3.0

- Register readable DSH model IDs: `deepseek-flash-1214`, `muse-ember`, and `gemini-helium`.
- Map those public IDs back to FreeCode wire aliases (`free`, `gemini-neon`) only at the Anthropic API boundary, so raw aliases no longer appear as registered model names.
- Keep legacy wire ids accepted by direct adapter calls. Existing sessions saved with 1.2.0's `free` / `gemini-neon` ids must reselect the model once because the directory no longer advertises those aliases.
- Update quota promotion matching to the public `gemini-helium` ID.

## 1.2.0

- Add a read-only quota preview sourced from FreeCode desktop's renderer cache: Helium promotion usage, remaining ratio, availability, reset time, and cache timestamp.
- Remove raw FreeCode model aliases from the visible model list; keep them only as hidden diagnostic attributes.
- Show the `free` model as **DeepSeek Flash 1214**.
- Label context/output/image capabilities as FreeCode-declared values and explain that 200K/32K are uniform client declarations.
- Make relay status auth-aware with a non-billable probe; never report stale config as ready.
- Recover automatically when catalog announcement fails; redact relay keys from diagnostic text.
- Add a scoped normal-proxy launcher for Helium without TUN or global environment changes.

## 1.0.0

- Initial DSH bundle: native `freecode` provider, loopback relay discovery, streaming, tool calls, image input, status chip, and self-test.
