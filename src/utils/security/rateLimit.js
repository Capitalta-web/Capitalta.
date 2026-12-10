/**
 * Rate limiting simple en memoria (ventana fija), sin servicios externos.
 *
 * LIMITACIÓN: el contador vive en la memoria de cada instancia. En Vercel (serverless) es
 * "best effort"; en Coolify/Docker con 1 réplica es exacto; con varias réplicas cada una cuenta
 * por separado. Para un límite global estricto: una tabla/función en Supabase o un KV.
 *
 * IP del cliente (getClientIp): ver CLIENT_IP_HEADER y TRUSTED_PROXY_HOPS en .env.example.
 */

export function createRateLimiter({ limit, windowMs, maxKeys = 10000 }) {
  if (!Number.isFinite(limit) || limit <= 0) throw new Error('limit inválido');
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new Error('windowMs inválido');

  const buckets = new Map();

  function prune(now) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
    // Si aún hay demasiadas claves, descarta las más antiguas.
    while (buckets.size > maxKeys) {
      const oldest = buckets.keys().next().value;
      buckets.delete(oldest);
    }
  }

  function check(key, now = Date.now()) {
    const k = String(key || 'anon');
    let bucket = buckets.get(k);
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxKeys) prune(now);
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(k, bucket);
    }
    bucket.count += 1;
    const allowed = bucket.count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - bucket.count),
      retryAfterMs: allowed ? 0 : bucket.resetAt - now
    };
  }

  function reset() {
    buckets.clear();
  }

  return { check, reset };
}

/**
 * IP del cliente según los encabezados que pone Vercel / el proxy.
 *
 * Es una estimación best effort en entornos serverless. En Coolify con una sola
 * réplica es exacta por instancia, siempre que la configuración de proxy sea
 * la esperada.
 */
export function getClientIp(request, env = process.env) {
  const headers = request?.headers;
  if (!headers || typeof headers.get !== 'function') return 'unknown';

  const getHeader = (name) => {
    const value = headers.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };

  const normalizeHeaderName = (name) => (typeof name === 'string' ? name.trim().toLowerCase() : '');
  const configuredHeader = normalizeHeaderName(env?.CLIENT_IP_HEADER);

  let candidate = '';
  if (configuredHeader && /^[a-z0-9-]{1,64}$/.test(configuredHeader)) {
    candidate = getHeader(configuredHeader).split(',')[0].trim();
  }
  // Si el header configurado no llegó (o no hay), se usa X-Forwarded-For.
  if (!candidate) {
    const forwarded = getHeader('x-forwarded-for');
    const forwardedParts = forwarded
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    if (forwardedParts.length) {
      const rawHops = env?.TRUSTED_PROXY_HOPS;
      const parsedHops = Number.parseInt(rawHops, 10);
      const hops = Number.isInteger(parsedHops) ? Math.min(10, Math.max(1, parsedHops)) : 1;

      // Cada proxy de confianza (Traefik en Coolify, la red de Vercel) agrega
      // al final la IP que ve. Por eso el último salto lo escribió nuestro
      // proxy; el primero lo puede inventar el cliente.
      const index = Math.min(forwardedParts.length - 1, Math.max(0, forwardedParts.length - hops));
      candidate = forwardedParts[index];
    } else {
      candidate = getHeader('x-real-ip');
    }
  }

  candidate = candidate.trim();
  if (!candidate) return 'unknown';
  return candidate.slice(0, 64);
}

/** Cabeceras estándar para respuestas 429. */
export function rateLimitHeaders(result) {
  return { 'Retry-After': String(Math.max(1, Math.ceil((result?.retryAfterMs || 0) / 1000))) };
}
