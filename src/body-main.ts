import './ui/styles.css';
import { startBodyApp as startApp, type BodyAppHandle as AppHandle } from './ui/bodyApp';
import './main-types';

window.__pg = { ready: false, error: null, app: null } as unknown as Window['__pg'];

function banner(message: string) {
  let b = document.getElementById('pg-error');
  if (!b) {
    b = document.createElement('div');
    b.id = 'pg-error';
    document.body.prepend(b);
  }
  b.textContent = message;
  window.__pg!.error = message;
}

window.addEventListener('error', (e) => banner(`Error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => banner(`Unhandled rejection: ${String((e as PromiseRejectionEvent).reason)}`));

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function boot() {
  const root = document.getElementById('app');
  if (!root) throw new Error('#app not found');
  if (!webglAvailable()) {
    root.innerHTML = '<div class="pg-nowebgl"><h1>WebGL is not available</h1><p>The 3D preview needs WebGL. Enable hardware acceleration or try another browser. The rest of FitCast does not depend on this page.</p></div>';
    banner('WebGL unavailable');
    window.__pg!.ready = true;
    return;
  }
  try {
    const app = startApp(root);
    (window.__pg as unknown as { app: AppHandle | null }).app = app;
    window.addEventListener('beforeunload', () => app.dispose());
    requestAnimationFrame(() => requestAnimationFrame(() => (window.__pg!.ready = true)));
  } catch (err) {
    banner(`Failed to start: ${err instanceof Error ? err.message : String(err)}`);
    window.__pg!.ready = true;
    throw err;
  }
}

boot();
