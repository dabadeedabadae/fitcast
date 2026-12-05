const { copyFileSync, mkdirSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const ORT = resolve('frontend/node_modules/onnxruntime-web/dist');
const MODELS = resolve(process.env.MODELS_SRC ?? '../public/models');
mkdirSync('frontend/public/ort', { recursive: true });
mkdirSync('frontend/public/ml', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) copyFileSync(resolve(ORT, f), resolve('frontend/public/ort', f));
for (const f of ['u2netp.onnx', 'U-2-Net-LICENSE.txt', 'mobilenetv2-12.onnx', 'synset.txt', 'onnx-models-LICENSE.txt']) {
  if (existsSync(resolve(MODELS, f))) copyFileSync(resolve(MODELS, f), resolve('frontend/public/ml', f));
  else if (!existsSync(resolve('frontend/public/ml', f))) throw new Error('missing ' + resolve(MODELS, f));
}
console.log('ml assets -> frontend/public/ort, frontend/public/ml');
