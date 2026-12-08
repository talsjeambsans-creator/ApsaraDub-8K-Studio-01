export type BinaryMediaKind = "mp4" | "wav" | "audio";

function isAbortLike(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) {
    throw new DOMException("Request aborted", "AbortError");
  }
}

export async function readResponseStreamBytes(
  res: Response,
  signal?: AbortSignal | null
): Promise<Uint8Array<ArrayBuffer>> {
  throwIfAborted(signal);

  const contentLengthHeader = res.headers.get("content-length");
  const expectedLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;

  let result: Uint8Array<ArrayBuffer>;

  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    const onAbort = () => {
      void reader.cancel().catch(() => {});
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      while (true) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          totalBytes += value.byteLength;
        }
      }
    } catch (err) {
      if (isAbortLike(err) || signal?.aborted) {
        throw new DOMException("Request aborted", "AbortError");
      }
      throw new Error(
        `ការអាន Stream ទិន្នន័យពីម៉ាស៊ីនមេត្រូវបានរំខាន (${
          err instanceof Error ? err.message : "Stream error"
        })`
      );
    } finally {
      signal?.removeEventListener("abort", onAbort);
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }

    const combined = new Uint8Array(new ArrayBuffer(totalBytes));
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    result = combined;
  } else {
    const ab = await res.arrayBuffer();
    result = new Uint8Array(ab.slice(0));
  }

  if (
    Number.isFinite(expectedLength) &&
    expectedLength > 0 &&
    result.byteLength < expectedLength
  ) {
    throw new Error(
      `Stream ទិន្នន័យមិនពេញលេញ (${result.byteLength}/${expectedLength} bytes)`
    );
  }

  return result;
}

interface PayloadInspection {
  looksLikeHtml: boolean;
  looksLikeJson: boolean;
  decodedText: string;
  extractedError: string | null;
}

function inspectPayloadBytes(
  bytes: Uint8Array,
  contentType: string,
  decodeLimit = 32768
): PayloadInspection {
  const ct = contentType.toLowerCase();
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, decodeLimit));
  let decodedText = "";
  try {
    decodedText = new TextDecoder("utf-8", { fatal: false }).decode(sample);
  } catch {
    decodedText = "";
  }
  const trimmed = decodedText.trimStart();
  const lowerTrimmed = trimmed.toLowerCase();
  const looksLikeHtml =
    ct.includes("text/html") ||
    lowerTrimmed.startsWith("<!doctype") ||
    lowerTrimmed.startsWith("<html") ||
    lowerTrimmed.startsWith("<head") ||
    lowerTrimmed.startsWith("<body") ||
    trimmed.startsWith("<");

  const looksLikeJson =
    !looksLikeHtml &&
    (ct.includes("application/json") ||
      trimmed.startsWith("{") ||
      trimmed.startsWith("["));

  let extractedError: string | null = null;
  if (looksLikeJson) {
    const fullText =
      bytes.byteLength <= decodeLimit
        ? decodedText
        : new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    try {
      const parsed = JSON.parse(fullText) as { error?: unknown; message?: unknown };
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.error === "string" && parsed.error.trim()) {
          extractedError = parsed.error.trim();
        } else if (typeof parsed.message === "string" && parsed.message.trim()) {
          extractedError = parsed.message.trim();
        }
      }
    } catch {
      extractedError = null;
    }
  } else if (!looksLikeHtml && ct.startsWith("text/") && trimmed.length > 0) {
    extractedError = trimmed.slice(0, 180);
  }

  return {
    looksLikeHtml,
    looksLikeJson,
    decodedText,
    extractedError,
  };
}

function isValidMp4Container(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 256) return false;
  // Scan top-level ISO BMFF boxes in the header region for 'ftyp' / 'moov' / 'mdat' / 'free'
  let offset = 0;
  let checkedBoxes = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 8 <= bytes.byteLength && checkedBoxes < 12) {
    const boxSize = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    if (
      type === "ftyp" ||
      type === "moov" ||
      type === "mdat" ||
      type === "wide" ||
      type === "free"
    ) {
      if (boxSize === 0 || boxSize >= 8) return true;
    }
    if (boxSize < 8) break;
    offset += boxSize;
    checkedBoxes++;
  }
  return false;
}

function isValidWavContainer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 44) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === "RIFF" && wave === "WAVE";
}

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
}

export async function fetchJsonSafe<T = Record<string, unknown>>(
  input: string,
  init: RequestInit = {},
  options?: { maxHtmlRetries?: number; fallbackError?: string }
): Promise<T> {
  const maxRetries = options?.maxHtmlRetries ?? 2;
  const fallbackError = options?.fallbackError ?? "សំណើទៅម៉ាស៊ីនមេមានបញ្ហា";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let res: Response;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      res = await fetch(input, init);
      bytes = await readResponseStreamBytes(res, init.signal);
    } catch (err) {
      if (isAbortLike(err) || init.signal?.aborted) throw err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 850 * (attempt + 1)));
        continue;
      }
      throw err instanceof Error ? err : new Error(fallbackError);
    }

    const contentType = res.headers.get("content-type") || "";
    const inspection = inspectPayloadBytes(bytes, contentType, bytes.byteLength || 32768);

    if (inspection.looksLikeHtml) {
      if (attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 850 * (attempt + 1)));
        continue;
      }
      throw new Error(
        `ការតភ្ជាប់ទៅម៉ាស៊ីនមេត្រូវបានរំខានបណ្តោះអាសន្ន (HTML ${res.status}) — សូម Reload ទំព័រ ហើយព្យាយាមម្តងទៀត។`
      );
    }

    const rawText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    let parsed: (T & { error?: string }) | null = null;
    try {
      parsed = (rawText.trim() ? JSON.parse(rawText) : {}) as T & { error?: string };
    } catch {
      parsed = null;
    }

    if (parsed === null) {
      if (attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      throw new Error(`${fallbackError} (${res.status})`);
    }

    if (!res.ok) {
      if (isTransientHttpStatus(res.status) && attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 850 * (attempt + 1)));
        continue;
      }
      throw new Error(parsed?.error || `${fallbackError} (${res.status})`);
    }

    return parsed;
  }

  throw new Error(fallbackError);
}

export async function fetchBinarySafe(
  input: string,
  init: RequestInit = {},
  options: {
    expectedKind: BinaryMediaKind;
    maxRetries?: number;
    minBytes?: number;
    fallbackError?: string;
  }
): Promise<{
  blob: Blob;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  headers: Headers;
}> {
  const maxRetries = options.maxRetries ?? 2;
  const fallbackError = options.fallbackError ?? "មិនអាចទទួលឯកសារពីម៉ាស៊ីនមេបានទេ";
  const defaultMinBytes =
    options.expectedKind === "mp4" ? 256 : 44;
  const minBytes = options.minBytes ?? defaultMinBytes;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let res: Response;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      res = await fetch(input, init);
      bytes = await readResponseStreamBytes(res, init.signal);
    } catch (err) {
      if (isAbortLike(err) || init.signal?.aborted) throw err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      throw err instanceof Error ? err : new Error(fallbackError);
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();

    if (res.status === 204 || bytes.byteLength === 0) {
      if (isTransientHttpStatus(res.status) && attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      throw new Error(`${fallbackError} (Empty stream ${res.status})`);
    }

    const inspection = inspectPayloadBytes(bytes, contentType);

    if (inspection.looksLikeHtml) {
      if (attempt < maxRetries && !init.signal?.aborted && res.status !== 413) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      if (res.status === 413) {
        throw new Error(
          "ទំហំវីដេអូធំពេកសម្រាប់ការបញ្ជូនទៅម៉ាស៊ីនមេ (HTTP 413) — សូមបើក Hardware AAC ឬបំបែកវីដេអូឱ្យខ្លីជាងនេះ។"
        );
      }
      throw new Error(
        `ការតភ្ជាប់ Render ទៅម៉ាស៊ីនមេត្រូវបានរំខាន (HTML ${res.status}) — សូមព្យាយាមម្តងទៀត។`
      );
    }

    if (!res.ok || inspection.looksLikeJson) {
      if (isTransientHttpStatus(res.status) && attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      throw new Error(
        inspection.extractedError || `${fallbackError} (HTTP ${res.status})`
      );
    }

    const containerValid =
      bytes.byteLength >= minBytes &&
      (options.expectedKind === "mp4"
        ? isValidMp4Container(bytes)
        : options.expectedKind === "wav"
        ? isValidWavContainer(bytes)
        : true);

    if (!containerValid) {
      if (attempt < maxRetries && !init.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      throw new Error(
        `${fallbackError} — ទិន្នន័យ ${options.expectedKind.toUpperCase()} ដែលទទួលបានមិនត្រឹមត្រូវ (${bytes.byteLength} bytes)`
      );
    }

    const resolvedMime =
      options.expectedKind === "mp4"
        ? "video/mp4"
        : options.expectedKind === "wav"
        ? "audio/wav"
        : contentType || "audio/wav";

    return {
      blob: new Blob([bytes.buffer], { type: resolvedMime }),
      bytes,
      contentType,
      headers: res.headers,
    };
  }

  throw new Error(fallbackError);
}

export async function postSseStream<TEvent = unknown>(
  input: string,
  init: RequestInit = {},
  onEvent: (eventName: string, data: TEvent) => void,
  options?: { fallbackError?: string }
): Promise<void> {
  const fallbackError = options?.fallbackError ?? "សំណើ Stream ទៅម៉ាស៊ីនមេមានបញ្ហា";
  throwIfAborted(init.signal);

  const res = await fetch(input, init);
  const contentType = (res.headers.get("content-type") || "").toLowerCase();

  if (!res.ok || !contentType.includes("text/event-stream")) {
    const bytes = await readResponseStreamBytes(res, init.signal);
    const inspection = inspectPayloadBytes(bytes, contentType, bytes.byteLength || 32768);
    if (inspection.looksLikeHtml) {
      throw new Error(
        `ការតភ្ជាប់ទៅម៉ាស៊ីនមេត្រូវបានរំខានបណ្តោះអាសន្ន (HTML ${res.status})`
      );
    }
    throw new Error(
      inspection.extractedError || `${fallbackError} (HTTP ${res.status})`
    );
  }

  if (!res.body || typeof res.body.getReader !== "function") {
    throw new Error(`${fallbackError} (Streaming not supported)`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let buffer = "";
  let receivedAnyEvent = false;

  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  init.signal?.addEventListener("abort", onAbort, { once: true });

  const dispatchBlock = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    receivedAnyEvent = true;
    const rawData = dataLines.join("\n");
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // keep raw string
    }
    if (eventName === "error") {
      const msg =
        parsed && typeof parsed === "object" && "error" in parsed
          ? String((parsed as { error?: unknown }).error || fallbackError)
          : String(rawData || fallbackError);
      throw new Error(msg);
    }
    onEvent(eventName, parsed as TEvent);
  };

  try {
    while (true) {
      throwIfAborted(init.signal);
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let sepIdx = buffer.indexOf("\n\n");
        while (sepIdx !== -1) {
          const block = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          if (block.trim()) dispatchBlock(block);
          sepIdx = buffer.indexOf("\n\n");
        }
      }
    }
    buffer += decoder.decode().replace(/\r\n/g, "\n");
    if (buffer.trim()) {
      for (const block of buffer.split(/\n\n+/)) {
        if (block.trim()) dispatchBlock(block);
      }
    }
    if (!receivedAnyEvent) {
      throw new Error(`${fallbackError} (Empty SSE stream)`);
    }
  } catch (err) {
    if (isAbortLike(err) || init.signal?.aborted) {
      throw new DOMException("Request aborted", "AbortError");
    }
    throw err instanceof Error ? err : new Error(fallbackError);
  } finally {
    init.signal?.removeEventListener("abort", onAbort);
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
