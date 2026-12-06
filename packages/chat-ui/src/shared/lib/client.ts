// Hosts configure this once before mounting the shared interface. The browser
// default keeps existing same-origin cookie behavior and native fetch semantics.
export interface ClientRuntime {
  request: (path: string, options?: RequestInit) => Promise<Response>;
  saveFile: (name: string, data: Blob) => Promise<void>;
  clipboardFiles?: () => Promise<File[]>;
  openAppConnection?: (origin: string, appId: string) => Promise<void>;
  openGoogleSignIn?: (url: string) => Promise<void>;
  reportError?: (message: string) => void;
}
let runtime: ClientRuntime | undefined;
let features = new Set<string>();
export function hasServerFeature(name: string) {
  return features.has(name);
}
function captureFeatures(response: Response) {
  features = new Set(
    (response.headers.get('X-Chat-Features') || '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  );
  return response;
}
export function configureClient(next?: ClientRuntime) {
  runtime = next;
}
export function isNativeClient() {
  return !!runtime;
}
export function readClientClipboardFiles() {
  return runtime?.clipboardFiles?.();
}
export function clientFetch(input: RequestInfo | URL, options?: RequestInit): Promise<Response> {
  if (!runtime) return globalThis.fetch(input, options).then(captureFeatures);
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    globalThis.location?.origin || 'http://localhost',
  );
  if (!url.pathname.startsWith('/api/'))
    return Promise.reject(new Error('Unsupported client request.'));
  return runtime.request(url.pathname + url.search, options).then(captureFeatures);
}
export function clientError(error: unknown) {
  const message = error instanceof Error ? error.message : 'The file could not be saved.';
  if (runtime?.reportError) runtime.reportError(message);
  else globalThis.alert?.(message);
}
export async function saveClientFile(name: string, data: Blob) {
  if (!runtime) throw new Error('Native file saving is unavailable.');
  await runtime.saveFile(name, data);
}

export async function openClientAppConnection(origin: string | undefined, appId: string) {
  if (!runtime?.openAppConnection || !origin) {
    throw new Error('This desktop build cannot open the account connection.');
  }
  await runtime.openAppConnection(origin, appId);
}

export async function openClientGoogleSignIn(url: string) {
  if (!runtime?.openGoogleSignIn) throw new Error('Update Redchats Desktop to use Google sign-in.');
  await runtime.openGoogleSignIn(url);
}
