export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const isRecord = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export async function limitedText(
  response: Pick<Response, 'body'>,
  maxBytes: number,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0,
    text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError(
          413,
          'TOO_LARGE',
          'The response is too large to import. Paste the relevant listing text instead.',
        );
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export async function providerFetch(url: string, init: RequestInit, fetcher: typeof fetch = fetch) {
  try {
    return await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(18000) });
  } catch {
    throw new ApiError(
      502,
      'PROVIDER_UNAVAILABLE',
      'The provider could not be reached. Please try again later.',
    );
  }
}
