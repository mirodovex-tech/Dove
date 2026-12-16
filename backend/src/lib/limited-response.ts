import { AppError } from './errors.js';

/** Bound upstream bytes before JSON/audio parsing. A provider's content-length
 * is only an early hint; chunked/misreported bodies are counted as they arrive. */
export async function readLimitedResponse(
  response: Response,
  maxBytes: number,
  code = 'AI_INVALID_RESPONSE',
): Promise<Buffer> {
  const tooLarge = () =>
    new AppError(502, code, 'The upstream response exceeded its resource limit.');
  if (Number(response.headers.get('content-length')) > maxBytes) {
    void response.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, bytes);
  } finally {
    reader.releaseLock();
  }
}
