// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
const JSON_CONTENT_TYPE = 'application/json';
const HTTP_NO_CONTENT = 204;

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
      'Content-Type': JSON_CONTENT_TYPE,
      ...(options.headers ?? {}),
    },
  });

  if (response.status === HTTP_NO_CONTENT) {
    return null;
  }

  const payload = await parsePayload(response);
  if (!response.ok) {
    throw buildRequestError(payload);
  }
  return payload;
}

async function parsePayload(response) {
  const contentType = response.headers.get('content-type') ?? '';
  return contentType.includes(JSON_CONTENT_TYPE)
    ? await response.json()
    : await response.text();
}

function buildRequestError(payload) {
  const message =
    typeof payload === 'string' ? payload : payload.detail ?? payload.title ?? 'Request failed';
  const error = new Error(message);
  error.payload = payload;
  return error;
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
