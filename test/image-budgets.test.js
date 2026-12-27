import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUEST_IMAGE_BUDGETS } from '../lib/image-budgets.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('image budgets define every field DSH 0.3.0 reads directly from the profile', () => {
  assert.deepEqual({ ...REQUEST_IMAGE_BUDGETS }, {
    maxRequestImageBytes: 20_971_520,
    maxRequestImages: 20,
    imageOffloadCountQuantum: 5,
    requestImageBudgetCount: 20,
    requestImagePixelBudget: 4_194_304,
    requestImageMaxBytes: 1_048_576,
    maxImageBytes: 1_048_576,
  });
  assert.ok(REQUEST_IMAGE_BUDGETS.imageOffloadCountQuantum <= REQUEST_IMAGE_BUDGETS.maxRequestImages);
  assert.ok(REQUEST_IMAGE_BUDGETS.requestImageBudgetCount <= Math.floor(REQUEST_IMAGE_BUDGETS.maxRequestImageBytes / 4));
});

test('index.js imports the shared image budget object instead of defining a partial inline copy', () => {
  const source = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  assert.match(source, /import \{ REQUEST_IMAGE_BUDGETS \} from '\.\/lib\/image-budgets\.js'/);
  assert.doesNotMatch(source, /const REQUEST_IMAGE_BUDGETS = Object\.freeze/);
});
