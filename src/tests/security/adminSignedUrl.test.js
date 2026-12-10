/**
 * @jest-environment node
 */

import { NextResponse } from 'next/server';

import { GET } from '@/app/api/admin/documentos/signed-url/route';
import { requireApiUser } from '@/utils/auth/apiGuards';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

jest.mock('@/utils/auth/apiGuards', () => ({
  requireApiUser: jest.fn()
}));

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const DOCUMENT_PATH = `${CLIENT_ID}/ine/1765000000000-ine.jpg`;

function createAdminClient({ document = null, databaseError = null, signedUrlError = null } = {}) {
  const maybeSingle = jest.fn().mockResolvedValue({ data: document, error: databaseError });
  const limit = jest.fn(() => ({ maybeSingle }));
  const order = jest.fn(() => ({ limit }));
  const chain = { order };
  const eq = jest.fn(() => chain);
  chain.eq = eq;
  const select = jest.fn(() => ({ eq }));
  const from = jest.fn(() => ({ select }));
  const createSignedUrl = jest.fn().mockResolvedValue({
    data: signedUrlError ? null : { signedUrl: 'https://example.com/firmado.pdf' },
    error: signedUrlError
  });
  const storage = { from: jest.fn(() => ({ createSignedUrl })) };

  return { from, storage, createSignedUrl };
}

function requestWith(params) {
  const searchParams = new URLSearchParams(params);
  return new Request(`http://localhost/api/admin/documentos/signed-url?${searchParams.toString()}`);
}

describe('GET /api/admin/documentos/signed-url', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('devuelve la respuesta del guard cuando el usuario no es administrador', async () => {
    requireApiUser.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Acceso denegado' }, { status: 403 })
    });
    createSupabaseServerClient.mockReturnValue(null);

    const response = await GET(requestWith({ cliente_id: CLIENT_ID }));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Acceso denegado' });
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });

  test('rechaza parámetros inválidos', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    createSupabaseServerClient.mockReturnValue(createAdminClient());

    const response = await GET(requestWith({ cliente_id: 'no-es-uuid', tipo: 'ine' }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'Parámetros inválidos' });
  });

  test('devuelve 404 cuando el documento no existe', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    createSupabaseServerClient.mockReturnValue(createAdminClient({ document: null }));

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'Documento no encontrado' });
  });

  test('devuelve 409 y no firma una ruta perteneciente a otro usuario', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    const adminClient = createAdminClient({
      document: {
        id: 'documento-1',
        tipo: 'ine',
        url: `${OTHER_CLIENT_ID}/ine/1765000000000-ine.jpg`,
        status: 'aprobado',
        uploaded_at: '2025-01-01T00:00:00.000Z'
      }
    });
    createSupabaseServerClient.mockReturnValue(adminClient);

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'El documento tiene una ruta no válida' });
    expect(adminClient.createSignedUrl).not.toHaveBeenCalled();
  });

  test('devuelve 409 si la ruta usa un tipo distinto al del documento', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    const adminClient = createAdminClient({
      document: {
        id: 'documento-1',
        tipo: 'ine',
        url: `${CLIENT_ID}/nominas/1765000000000-n.pdf`,
        status: 'aprobado',
        uploaded_at: '2025-01-01T00:00:00.000Z'
      }
    });
    createSupabaseServerClient.mockReturnValue(adminClient);

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'El documento tiene una ruta no válida' });
    expect(adminClient.createSignedUrl).not.toHaveBeenCalled();
  });

  test('devuelve 409 si la ruta no tiene timestamp', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    const adminClient = createAdminClient({
      document: {
        id: 'documento-1',
        tipo: 'ine',
        url: `${CLIENT_ID}/ine/INE.jpg`,
        status: 'aprobado',
        uploaded_at: '2025-01-01T00:00:00.000Z'
      }
    });
    createSupabaseServerClient.mockReturnValue(adminClient);

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'El documento tiene una ruta no válida' });
    expect(adminClient.createSignedUrl).not.toHaveBeenCalled();
  });

  test('devuelve una URL firmada con expiración de 60 segundos', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    const adminClient = createAdminClient({
      document: {
        id: 'documento-1',
        tipo: 'ine',
        url: DOCUMENT_PATH,
        status: 'aprobado',
        uploaded_at: '2025-01-01T00:00:00.000Z'
      }
    });
    createSupabaseServerClient.mockReturnValue(adminClient);

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      url: 'https://example.com/firmado.pdf',
      expiresIn: 60,
      documento: {
        id: 'documento-1',
        tipo: 'ine',
        status: 'aprobado',
        uploaded_at: '2025-01-01T00:00:00.000Z'
      }
    });
    expect(adminClient.createSignedUrl).toHaveBeenCalledWith(DOCUMENT_PATH, 60);
  });

  test('oculta el error original de la base de datos', async () => {
    requireApiUser.mockResolvedValue({ ok: true, user: { id: CLIENT_ID }, role: 'admin' });
    createSupabaseServerClient.mockReturnValue(
      createAdminClient({
        databaseError: { message: 'detalle interno secreto', code: '42501' }
      })
    );

    const response = await GET(requestWith({ cliente_id: CLIENT_ID, tipo: 'ine' }));
    const bodyText = await response.text();

    expect(response.status).toBe(500);
    expect(bodyText).not.toContain('detalle interno secreto');
  });
});
