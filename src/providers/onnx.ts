import * as ort from 'onnxruntime-web';

export type OrtSession = ort.InferenceSession;
export const OrtTensor = ort.Tensor;

export interface OnnxOptions {
  preferWebGpu?: boolean;
  wasmThreads?: number;
}

let configured = false;
export function configureOrt(opts: OnnxOptions = {}): void {
  if (configured) return;
  configured = true;
  if (typeof window !== 'undefined') {
    ort.env.wasm.wasmPaths = '/ort/';
    ort.env.wasm.numThreads = opts.wasmThreads ?? 1;
  }
}

export async function loadSession(modelPathOrUrl: string, opts: OnnxOptions = {}): Promise<OrtSession> {
  configureOrt(opts);
  const providers: ort.InferenceSession.ExecutionProviderConfig[] = [];
  if (opts.preferWebGpu && typeof navigator !== 'undefined' && 'gpu' in navigator) providers.push('webgpu');
  providers.push('wasm');
  return ort.InferenceSession.create(modelPathOrUrl, { executionProviders: providers, graphOptimizationLevel: 'all' });
}

export function float32Tensor(data: Float32Array, dims: number[]): ort.Tensor {
  return new ort.Tensor('float32', data, dims);
}
