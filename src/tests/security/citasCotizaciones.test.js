/**
 * @jest-environment node
 */

import { POST as postCita } from '@/app/api/citas/route';
import { POST as postCotizacion } from '@/app/api/cotizaciones/route';
import { createSupabaseServerClient } from '@/utils/supabaseClient';
import { getServerAuth } from '@/utils/auth/serverAuth';
import { createUserSupabaseClient } from '@/utils/auth/userClient';

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

jest.mock('@/utils/auth/serverAuth', () => ({
  getServerAuth: jest.fn(),
  requirePageRole: jest.fn()
}));

jest.mock('@/utils/auth/userClient', () => ({
  createUserSupabaseClient: jest.fn()
}));

const USUARIO_ID = '22222222-2222-4222-8222-222222222222';
const SOLICITUD_ID = '11111111-1111-4111-8111-111111111111';

// Cliente de Supabase con la sesión del usuario: solicitudes propias y un insert en citas que falla en la base.
function createUserSupabaseMock() {
  const insert = jest.fn(() => ({
    select: jest.fn(() => ({
      single: jest.fn().mockResolvedValue({ data: null, error: SUPABASE_ERROR })
    }))
  }));

  const from = jest.fn((table) => {
    if (table === 'solicitudes') {
      return {
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: { id: SOLICITUD_ID, cliente_id: USUARIO_ID }, error: null })
          }))
        }))
      };
    }

    if (table === 'citas') {
      return { insert };
    }

    throw new Error(`Tabla inesperada: ${table}`);
  });

  return { from, insert };
}

const SUPABASE_ERROR = {
  message: 'duplicate key value violates unique constraint secreto_interno',
  code: '23505'
};

function createSupabaseMock() {
  const single = jest.fn().mockResolvedValue({ data: null, error: SUPABASE_ERROR });
  const select = jest.fn(() => ({ single }));
  const insert = jest.fn(() => ({ select }));
  const from = jest.fn(() => ({ insert }));

  return { from, insert, select, single };
}

function buildCitaBody(overrides = {}) {
  return JSON.stringify({
    solicitud_id: SOLICITUD_ID,
    sucursal_id: 'polanco',
    fecha: '2025-05-20',
    hora: '10:30',
    nombre_cliente: 'Cliente de prueba',
    email: 'cliente@example.com',
    telefono: '5555555555',
    codigo_cita: 'CITA-001',
    ...overrides
  });
}

function buildCotizacionBody(overrides = {}) {
  return JSON.stringify({
    lead_id: '11111111-1111-4111-8111-111111111111',
    monto: 100000,
    plazo: 12,
    tasa_anual: 18,
    pago_mensual: 9500,
    interes_total: 14000,
    total_a_pagar: 114000,
    tabla_amortizacion: [{ periodo: 1, pago: 9500 }],
    ...overrides
  });
}

function buildRequest(url, body, ip = '8.8.8.8', options = {}) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
      ...options.headers
    },
    body
  });
}

describe('Seguridad de citas y cotizaciones', () => {
  let consoleErrorSpy;
  let userSupabaseMock;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    createSupabaseServerClient.mockReturnValue(createSupabaseMock());

    userSupabaseMock = createUserSupabaseMock();
    getServerAuth.mockResolvedValue({ user: { id: USUARIO_ID }, role: 'cliente', configured: true });
    createUserSupabaseClient.mockResolvedValue(userSupabaseMock);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('POST /api/citas oculta el error de la base de datos', async () => {
    const response = await postCita(buildRequest('http://localhost/api/citas', buildCitaBody(), '1.1.1.1'));
    const responseText = await response.text();

    expect(response.status).toBe(500);
    expect(responseText).not.toContain('secreto_interno');
    // Confirma que el 500 viene del error de la base y no de un fallo previo (p. ej. cookies fuera de un request).
    expect(userSupabaseMock.insert).toHaveBeenCalledTimes(1);
  });

  test('POST /api/cotizaciones oculta el error de la base de datos', async () => {
    const response = await postCotizacion(buildRequest('http://localhost/api/cotizaciones', buildCotizacionBody(), '2.2.2.2'));
    const responseText = await response.text();

    expect(response.status).toBe(500);
    expect(responseText).not.toContain('secreto_interno');
  });

  test('POST /api/citas devuelve 413 si el cuerpo supera 8 KB', async () => {
    const body = buildCitaBody({ notas: 'a'.repeat(9 * 1024) });
    const response = await postCita(buildRequest('http://localhost/api/citas', body, '3.3.3.3'));

    expect(response.status).toBe(413);
  });

  test('POST /api/citas devuelve 400 si el JSON es inválido', async () => {
    const response = await postCita(buildRequest('http://localhost/api/citas', '{invalid-json', '4.4.4.4'));

    expect(response.status).toBe(400);
  });

  test('POST /api/citas sin sesión responde 401 y no inserta', async () => {
    getServerAuth.mockResolvedValue({ user: null, role: null, configured: true });

    const response = await postCita(buildRequest('http://localhost/api/citas', buildCitaBody(), '5.5.5.5'));

    expect(response.status).toBe(401);
    expect(userSupabaseMock.insert).not.toHaveBeenCalled();
  });

  test('POST /api/citas limita a cinco solicitudes por minuto desde la misma IP', async () => {
    for (let index = 0; index < 5; index += 1) {
      const response = await postCita(buildRequest('http://localhost/api/citas', buildCitaBody(), '9.9.9.9'));
      expect(response.status).toBe(500);
    }

    // Los cinco 500 anteriores deben venir del insert en la base, no de un fallo previo.
    expect(userSupabaseMock.insert).toHaveBeenCalledTimes(5);

    const response = await postCita(buildRequest('http://localhost/api/citas', buildCitaBody(), '9.9.9.9'));

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.'
    });
  });
});
