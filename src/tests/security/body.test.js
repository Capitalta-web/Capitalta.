/**
 * @jest-environment node
 */

import { readJsonBody, isWithinSize } from '@/utils/http/body';

describe('readJsonBody', () => {
  test('rechaza por content-length', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'content-length': '1000' },
      body: '{}'
    });

    const result = await readJsonBody(request, { maxBytes: 100 });

    expect(result.ok).toBe(false);
    expect(result.response.status).toBe(413);
    await expect(result.response.json()).resolves.toEqual({ error: 'Solicitud demasiado grande' });
  });

  test('rechaza por el tamaño real del cuerpo', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ value: 'a'.repeat(200) })
    });

    const result = await readJsonBody(request, { maxBytes: 100 });

    expect(result.ok).toBe(false);
    expect(result.response.status).toBe(413);
  });

  test('rechaza JSON inválido', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      body: '{invalid'
    });

    const result = await readJsonBody(request, { maxBytes: 1000 });

    expect(result.ok).toBe(false);
    expect(result.response.status).toBe(400);
    await expect(result.response.json()).resolves.toEqual({ error: 'Solicitud inválida' });
  });

  test('rechaza arrays', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      body: '[]'
    });

    const result = await readJsonBody(request, { maxBytes: 1000 });

    expect(result.ok).toBe(false);
    expect(result.response.status).toBe(400);
  });

  test('acepta un objeto JSON', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ name: 'Ana' })
    });

    const result = await readJsonBody(request, { maxBytes: 1000 });

    expect(result.ok).toBe(true);
    expect(result.data).toEqual({ name: 'Ana' });
  });
});

describe('isWithinSize', () => {
  test('determina si el valor serializado cabe', () => {
    expect(isWithinSize({ value: 'hola' }, 100)).toBe(true);
    expect(isWithinSize({ value: 'hola' }, 5)).toBe(false);
  });

  test('devuelve false si no puede serializarse', () => {
    const cyclic = {};
    cyclic.self = cyclic;

    expect(isWithinSize(cyclic, 1000)).toBe(false);
  });
});
