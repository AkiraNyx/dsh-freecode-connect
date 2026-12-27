/**
 * Resolved DSH 0.3.0 / dsh-llm-pi-ai image budgets for FreeCode profiles.
 *
 * PiAiAdapter reads these fields directly from the hand-built profile:
 * `maxRequestImages` and `imageOffloadCountQuantum` feed image offload
 * accounting, `maxImageBytes` is the per-image cap consumed by
 * `imageRequestTarget`, and `requestImageBudgetCount` / `requestImagePixelBudget`
 * determine the remaining limits. Keep every field defined so a profile does
 * not silently lose its count or per-image bounds.
 */
export const REQUEST_IMAGE_BUDGETS = Object.freeze({
  maxRequestImageBytes: 20_971_520,
  maxRequestImages: 20,
  imageOffloadCountQuantum: 5,
  requestImageBudgetCount: 20,
  requestImagePixelBudget: 4_194_304,
  requestImageMaxBytes: 1_048_576,
  // Normalized field name consumed by DSH 0.3.0's resolveImageRequestBudget().
  maxImageBytes: 1_048_576,
});
