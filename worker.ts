import { onRequest, type Env as ApiEnv } from './functions/api/[[path]].ts';

interface WorkerAssetsBinding {
  fetch(input: Request | URL | string): Promise<Response>;
}

export interface WorkerEnv extends ApiEnv {
  ASSETS?: WorkerAssetsBinding;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding (ASSETS) is not configured.', { status: 404 });
  },
};
