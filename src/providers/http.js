// Tiny fetch wrapper so provider errors are readable instead of "fetch failed".

export class ProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = 502;
  }
}

export async function postJson(url, body, headers = {}) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new ProviderError(`Could not reach ${url}: ${err.cause?.message ?? err.message}`);
  }

  const text = await res.text();
  if (!res.ok) {
    throw new ProviderError(`${url} returned ${res.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text);
}
