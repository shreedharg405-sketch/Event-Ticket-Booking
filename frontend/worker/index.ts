interface WorkerEnv {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  BACKEND_URL?: string;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const backendOrigin = (
        env.BACKEND_URL || 'https://event-ticket-booking-api.onrender.com'
      ).replace(/\/+$/, '');
      const targetUrl = `${backendOrigin}${url.pathname}${url.search}`;
      const headers = new Headers(request.headers);
      headers.delete('host');

      const proxiedRequest = new Request(targetUrl, {
        method: request.method,
        headers,
        body:
          request.method === 'GET' || request.method === 'HEAD'
            ? undefined
            : request.body,
        redirect: 'manual'
      });

      return fetch(proxiedRequest);
    }

    return env.ASSETS.fetch(request);
  }
};

