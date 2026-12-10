import { NextResponse } from 'next/server';

const INVALID_JSON = { error: 'Solicitud inválida' };
const TOO_LARGE = { error: 'Solicitud demasiado grande' };

function jsonError(payload, status) {
  return NextResponse.json(payload, { status });
}

export async function readJsonBody(request, { maxBytes }) {
  const contentLength = request?.headers?.get?.('content-length');
  if (contentLength !== null && contentLength !== undefined && contentLength !== '') {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, response: jsonError(TOO_LARGE, 413) };
    }
  }

  let text;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: jsonError(INVALID_JSON, 400) };
  }

  if (Buffer.byteLength(text) > maxBytes) {
    return { ok: false, response: jsonError(TOO_LARGE, 413) };
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, response: jsonError(INVALID_JSON, 400) };
  }

  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, response: jsonError(INVALID_JSON, 400) };
  }

  return { ok: true, data };
}

export function isWithinSize(value, maxBytes) {
  try {
    return Buffer.byteLength(JSON.stringify(value ?? null)) <= maxBytes;
  } catch {
    return false;
  }
}
