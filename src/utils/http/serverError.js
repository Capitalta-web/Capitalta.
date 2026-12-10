import { NextResponse } from 'next/server';

export function logServerError(tag, err) {
  const code = err?.code || 'UNKNOWN';
  const message = err?.message || 'Error desconocido';
  console.error(`[${tag}]`, { code, message });
}

export function serverErrorResponse(tag, err, { status = 500, message = 'Ocurrió un error interno. Intenta de nuevo más tarde.' } = {}) {
  logServerError(tag, err);
  return NextResponse.json({ error: message }, { status });
}
