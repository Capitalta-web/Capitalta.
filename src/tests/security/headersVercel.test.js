/**
 * @jest-environment node
 */

import { buildCsp } from '@/utils/security/headers.mjs';

function directive(csp, name) {
  const prefix = `${name} `;
  const selected = csp
    .split('; ')
    .find((part) => part.startsWith(prefix));

  return selected ? selected.slice(prefix.length) : '';
}

describe('CSP para despliegues fuera de Vercel', () => {
  const baseEnv = {
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://abcd.supabase.co'
  };

  it('no incluye orígenes de Vercel ni Pusher fuera de Vercel', () => {
    const csp = buildCsp(baseEnv);

    expect(csp.toLowerCase()).not.toContain('vercel');
    expect(csp.toLowerCase()).not.toContain('pusher');
    // Ninguna directiva debe quedar con valores vacíos o booleanos (p. ej. "frame-src 'self' false").
    csp.split('; ').forEach((part) => {
      expect(part.split(' ')).not.toEqual(expect.arrayContaining(['false', 'null', 'undefined', '']));
    });
  });

  it('incluye los orígenes de Vercel cuando VERCEL=1', () => {
    const csp = buildCsp({ ...baseEnv, VERCEL: '1' });

    expect(directive(csp, 'script-src')).toContain('https://va.vercel-scripts.com');
    expect(directive(csp, 'connect-src')).toContain('https://vitals.vercel-insights.com');
  });
});

