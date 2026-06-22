function buildUrl(path, query = {}) {
  const url = new URL(path, window.location.origin);
  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((entry) => url.searchParams.append(key, entry));
      return;
    }

    url.searchParams.set(key, String(value));
  });
  return url;
}

async function request(path, options = {}, query = undefined) {
  const response = await fetch(buildUrl(path, query), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const error = new Error(
      typeof payload === 'string' ? payload : payload.detail ?? payload.title ?? 'Request failed',
    );
    error.payload = payload;
    throw error;
  }

  return payload;
}

export const api = {
  get(path, query) {
    return request(path, { method: 'GET' }, query);
  },
  post(path, body) {
    return request(path, { method: 'POST', body: JSON.stringify(body) });
  },
  patch(path, body) {
    return request(path, { method: 'PATCH', body: JSON.stringify(body) });
  },
};
