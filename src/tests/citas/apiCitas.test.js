/** @jest-environment node */

import { NextRequest } from 'next/server';

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

import { createSupabaseServerClient } from '@/utils/supabaseClient';
import { GET, POST } from '@/app/api/citas/route';

const SOLICITUD_ID = '550e8400-e29b-41d4-a716-446655440000';
const ANALISTA_ID = '123e4567-e89b-42d3-a456-426614174000';

function crearRequest(url, body) {
  return new NextRequest(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function crearMockSupabase({ datos = [], error = null } = {}) {
  const resultadoConsulta = Promise.resolve({ data: datos, error });

  const select = jest.fn(() => ({
    eq: jest.fn(() => ({
      order: jest.fn(() => resultadoConsulta)
    })),
    order: jest.fn(() => resultadoConsulta)
  }));

  const insert = jest.fn(() => ({
    select: jest.fn(() => ({
      single: jest.fn(() =>
        Promise.resolve(
          error
            ? { data: null, error }
            : {
                data: {
                  id: 'mock-id',
                  solicitud_id: SOLICITUD_ID,
                  analista_id: null,
                  fecha_hora: '2026-12-10T09:00:00',
                  ...(datos[0] || {})
                },
                error: null
              }
        )
      )
    }))
  }));

  const from = jest.fn(() => ({
    insert,
    select
  }));

  return {
    cliente: { from },
    from,
    insert,
    select
  };
}

describe('API de citas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  describe('POST', () => {
    it('responde 503 cuando Supabase no está configurado y no expone datos internos', async () => {
      createSupabaseServerClient.mockReturnValue(null);

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain('mock-id');
    });

    it('responde 400 cuando falta solicitud_id', async () => {
      createSupabaseServerClient.mockReturnValue(crearMockSupabase());

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'solicitud_id es obligatorio y debe ser un UUID válido'
      });
    });

    it('responde 400 cuando solicitud_id no es un UUID', async () => {
      createSupabaseServerClient.mockReturnValue(crearMockSupabase());

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: 'no-es-uuid',
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'solicitud_id es obligatorio y debe ser un UUID válido'
      });
    });

    it('responde 400 cuando la fecha es inválida', async () => {
      createSupabaseServerClient.mockReturnValue(crearMockSupabase());

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-02-30',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'La fecha y hora no son válidas'
      });
    });

    it('inserta únicamente las columnas reales de citas', async () => {
      const supabase = crearMockSupabase();
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00',
          sucursal_id: 'no-debe-insertarse',
          nombre_cliente: 'No debe insertarse',
          codigo_cita: 'NO-INSERTAR',
          status: 'confirmada',
          cliente_id: 'no-debe-insertarse'
        })
      );

      expect(supabase.from).toHaveBeenCalledWith('citas');
      expect(supabase.insert).toHaveBeenCalledTimes(1);
      expect(supabase.insert).toHaveBeenCalledWith({
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00'
      });

      const inserted = supabase.insert.mock.calls[0][0];
      expect(inserted).not.toHaveProperty('sucursal_id');
      expect(inserted).not.toHaveProperty('fecha');
      expect(inserted).not.toHaveProperty('hora');
      expect(inserted).not.toHaveProperty('nombre_cliente');
      expect(inserted).not.toHaveProperty('codigo_cita');
      expect(inserted).not.toHaveProperty('status');
      expect(inserted).not.toHaveProperty('cliente_id');

      expect(response.status).toBe(201);
      await expect(response.json()).resolves.toEqual({
        cita: {
          id: 'mock-id',
          solicitud_id: SOLICITUD_ID,
          analista_id: null,
          fecha_hora: '2026-12-10T09:00:00',
          fecha: '2026-12-10',
          hora: '09:00'
        }
      });
    });

    it('incluye analista_id cuando es un UUID válido', async () => {
      const supabase = crearMockSupabase();
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          analista_id: ANALISTA_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(supabase.insert).toHaveBeenCalledWith({
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00',
        analista_id: ANALISTA_ID
      });
      expect(response.status).toBe(201);
    });

    it('responde 403 sin detalles cuando Supabase rechaza la operación por RLS', async () => {
      const supabase = crearMockSupabase({
        error: {
          code: '42501',
          message: 'RLS policy violation: detalle privado'
        }
      });
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(403);
      const cuerpo = await response.text();
      expect(cuerpo).not.toContain('policy');
      expect(cuerpo).not.toContain('detalle privado');
      expect(JSON.parse(cuerpo)).toEqual({
        error: 'No hay permiso para registrar la cita'
      });
    });

    it('responde 500 sin exponer el mensaje de error de la base de datos', async () => {
      const mensajeSecreto = 'conexión rechazada: host-db-interno';
      const supabase = crearMockSupabase({
        error: {
          code: 'PGRST116',
          message: mensajeSecreto
        }
      });
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await POST(
        crearRequest('http://localhost/api/citas', {
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      );

      expect(response.status).toBe(500);
      const cuerpo = await response.text();
      expect(cuerpo).not.toContain(mensajeSecreto);
      expect(JSON.parse(cuerpo)).toEqual({
        error: 'No se pudo guardar la cita'
      });
    });
  });

  describe('GET', () => {
    it('responde 503 cuando Supabase no está configurado', async () => {
      createSupabaseServerClient.mockReturnValue(null);

      const response = await GET(crearRequest(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`));

      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({
        error: 'Servicio de citas no disponible: Supabase no está configurado'
      });
    });

    it('responde 400 cuando se intenta consultar por codigo_cita', async () => {
      const supabase = crearMockSupabase();
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await GET(crearRequest('http://localhost/api/citas?codigo_cita=ABC-123'));

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'El esquema de citas no tiene codigo_cita; utiliza solicitud_id para consultar las citas'
      });
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('filtra por solicitud_id y devuelve fecha y hora derivadas', async () => {
      const supabase = crearMockSupabase({
        datos: [
          {
            id: 'cita-1',
            solicitud_id: SOLICITUD_ID,
            analista_id: null,
            fecha_hora: '2026-12-10T09:00:00'
          }
        ]
      });
      createSupabaseServerClient.mockReturnValue(supabase);

      const response = await GET(crearRequest(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`));

      expect(supabase.from).toHaveBeenCalledWith('citas');
      expect(supabase.select).toHaveBeenCalledWith('id, solicitud_id, analista_id, fecha_hora');

      const consulta = supabase.select.mock.results[0].value;
      expect(consulta.eq).toHaveBeenCalledWith('solicitud_id', SOLICITUD_ID);
      expect(consulta.eq.mock.results[0].value.order).toHaveBeenCalledWith('fecha_hora', { ascending: false });

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        citas: [
          {
            id: 'cita-1',
            solicitud_id: SOLICITUD_ID,
            analista_id: null,
            fecha_hora: '2026-12-10T09:00:00',
            fecha: '2026-12-10',
            hora: '09:00'
          }
        ]
      });
    });
  });
});
