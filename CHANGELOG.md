# Changelog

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
