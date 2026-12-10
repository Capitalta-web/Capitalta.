/**
 * @jest-environment node
 */

import { GET, HEAD } from '@/app/api/health/route';

describe('endpoint de salud', () => {
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-123';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
  });

  afterEach(() => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  });

  it('responde con información de liveness sin datos sensibles', async () => {
    const response = await GET();
    const body = await response.json();
    const serialized = JSON.stringify(body);

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(typeof body.uptime).toBe('number');
    expect(body.uptime).toBeGreaterThanOrEqual(0);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(serialized).not.toContain('fake-service-role-123');
    expect(serialized).not.toContain('https://fake.supabase.co');
    expect(serialized.toLowerCase()).not.toContain('supabase');
  });

  it('responde HEAD con estado 200 y sin cuerpo', async () => {
    const response = await HEAD();

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});

