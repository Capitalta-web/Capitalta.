/** @jest-environment node */

import { GET, POST } from '@/app/api/citas/route';
import { ROLES } from '@/utils/auth/roles';
import { createUserSupabaseClient } from '@/utils/auth/userClient';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

jest.mock('@/utils/auth/serverAuth', () => ({
  getServerAuth: jest.fn(),
  requirePageRole: jest.fn()
}));

jest.mock('@/utils/auth/userClient', () => ({
  createUserSupabaseClient: jest.fn()
}));

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

import { getServerAuth } from '@/utils/auth/serverAuth';

const USUARIO_ID = '550e8400-e29b-41d4-a716-446655440000';
const OTRO_USUARIO_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
const SOLICITUD_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const SOLICITUD_ID_V7 = '018f7f2e-4d1e-7c3a-8b5d-9e2f1a6c4d70';
const ANALISTA_ID = '9f8d6c4b-2a1e-4f3d-8c7b-6a5d4e3f2a1b';
const CITA_ID = '4b8e5d2c-7a19-4f63-b2d8-1e9c7a5f3b20';

let contadorIp = 0;
let llamadasInsert;
let mockCliente;
let mockServicio;

function crearUuid(ip) {
  return `${ip}-4a3b-4c2d-8e1f-${String(contadorIp).padStart(12, '0')}`;
}

function crearSolicitud(clienteId = USUARIO_ID, id = SOLICITUD_ID) {
  return { id, cliente_id: clienteId };
}

// Fake encadenable mínimo del query builder de supabase-js (select/insert/eq/in/order/maybeSingle/single).
function crearClienteSupabase() {
  const cliente = {
    solicitud: crearSolicitud(),
    solicitudes: [{ id: SOLICITUD_ID }],
    citas: [
      {
        id: CITA_ID,
        solicitud_id: SOLICITUD_ID,
        analista_id: null,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ],
    citaCreada: null,
    errorSolicitud: null,
    errorSolicitudes: null,
    errorCitas: null,
    errorInsert: null
  };

  function constructor(tabla) {
    const estado = { insertado: null };

    const resolver = (modo) => {
      if (tabla === 'solicitudes') {
        if (modo === 'maybeSingle') return { data: cliente.solicitud, error: cliente.errorSolicitud };
        return { data: cliente.solicitudes, error: cliente.errorSolicitudes };
      }

      if (tabla === 'citas') {
        if (estado.insertado) {
          if (cliente.errorInsert) return { data: null, error: cliente.errorInsert };
          return {
            data: cliente.citaCreada || {
              id: CITA_ID,
              solicitud_id: estado.insertado.solicitud_id,
              analista_id: estado.insertado.analista_id ?? null,
              fecha_hora: estado.insertado.fecha_hora
            },
            error: null
          };
        }
        return { data: cliente.citas, error: cliente.errorCitas };
      }

      throw new Error(`Tabla inesperada: ${tabla}`);
    };

    const cadena = {
      select: jest.fn(() => cadena),
      eq: jest.fn(() => cadena),
      in: jest.fn(() => cadena),
      order: jest.fn(() => cadena),
      insert: jest.fn((fila) => {
        estado.insertado = fila;
        llamadasInsert.push(fila);
        return cadena;
      }),
      maybeSingle: jest.fn(() => Promise.resolve(resolver('maybeSingle'))),
      single: jest.fn(() => Promise.resolve(resolver('single'))),
      then: (alCumplir, alRechazar) => Promise.resolve(resolver('lista')).then(alCumplir, alRechazar)
    };

    return cadena;
  }

  cliente.from = jest.fn((tabla) => constructor(tabla));

  return cliente;
}

function crearPeticion(url, opciones = {}) {
  const ip = opciones.ip || crearUuid(contadorIp++);
  const cabeceras = new Headers(opciones.headers || {});

  cabeceras.set('x-forwarded-for', ip);

  return new Request(url, {
    method: opciones.method || 'POST',
    headers: cabeceras,
    body: opciones.body,
    ...opciones.requestOptions
  });
}

function cuerpoJson(datos) {
  return JSON.stringify(datos);
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.CITAS_INSERT_WITH_SERVICE_ROLE;

  llamadasInsert = [];
  mockCliente = crearClienteSupabase();
  mockServicio = crearClienteSupabase();

  getServerAuth.mockResolvedValue({
    user: { id: USUARIO_ID },
    role: ROLES.CLIENTE,
    configured: true
  });

  createUserSupabaseClient.mockResolvedValue(mockCliente);
  createSupabaseServerClient.mockReturnValue(mockServicio);
});

describe('POST /api/citas', () => {
  test('sin sesión responde 401 y nunca inserta', async () => {
    getServerAuth.mockResolvedValue({
      user: null,
      role: null,
      configured: true
    });

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(401);
    expect(llamadasInsert).toHaveLength(0);
  });

  test('con Supabase no configurado responde 503', async () => {
    getServerAuth.mockResolvedValue({
      user: null,
      role: null,
      configured: false
    });

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ error: 'Servicio no disponible' });
    expect(llamadasInsert).toHaveLength(0);
  });

  test('con sesión pero sin cliente de Supabase del usuario responde 503 con mensaje claro y no simula la cita', async () => {
    createUserSupabaseClient.mockResolvedValue(null);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({ solicitud_id: SOLICITUD_ID, fecha: '2026-12-10', hora: '09:00' })
      })
    );

    expect(respuesta.status).toBe(503);
    const cuerpo = await respuesta.text();
    expect(cuerpo).toContain('Supabase no está configurado');
    expect(cuerpo).not.toContain('mock-id');
    expect(llamadasInsert).toHaveLength(0);
  });

  test('rechaza una solicitud ajena con 403 y no inserta', async () => {
    mockCliente.solicitud = crearSolicitud(OTRO_USUARIO_ID);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: 'No tienes acceso a esta solicitud' });
    expect(llamadasInsert).toHaveLength(0);
  });

  test('rechaza una solicitud inexistente con 403 y el mismo mensaje', async () => {
    mockCliente.solicitud = null;

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: 'No tienes acceso a esta solicitud' });
    expect(llamadasInsert).toHaveLength(0);
  });

  test('crea una cita válida con el cliente del usuario', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(llamadasInsert).toEqual([
      {
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ]);
    expect(await respuesta.json()).toEqual({
      cita: {
        id: CITA_ID,
        solicitud_id: SOLICITUD_ID,
        analista_id: null,
        fecha_hora: '2026-12-10T09:00:00',
        fecha: '2026-12-10',
        hora: '09:00'
      }
    });
    expect(createUserSupabaseClient).toHaveBeenCalledTimes(1);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });

  test('un cliente ignora analista_id incluso si es inválido', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00',
          analista_id: 'no-es-uuid'
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(llamadasInsert).toEqual([
      {
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ]);
  });

  test('un administrador puede crear una cita de otro cliente e incluir analista_id', async () => {
    getServerAuth.mockResolvedValue({
      user: { id: USUARIO_ID },
      role: ROLES.ADMIN,
      configured: true
    });
    mockCliente.solicitud = crearSolicitud(OTRO_USUARIO_ID);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00',
          analista_id: ANALISTA_ID
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(llamadasInsert).toEqual([
      {
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00',
        analista_id: ANALISTA_ID
      }
    ]);
  });

  test('un administrador recibe 400 si analista_id no es un UUID', async () => {
    getServerAuth.mockResolvedValue({
      user: { id: USUARIO_ID },
      role: ROLES.ADMIN,
      configured: true
    });

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00',
          analista_id: 'no-es-uuid'
        })
      })
    );

    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: 'analista_id debe ser un UUID válido' });
    expect(llamadasInsert).toHaveLength(0);
  });

  test('no incluye analista_id cuando no se envía', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(llamadasInsert[0]).not.toHaveProperty('analista_id');
  });

  test('valida solicitud_id ausente, solicitud_id inválida y fecha inválida', async () => {
    const casos = [
      {
        body: { fecha: '2026-12-10', hora: '09:00' },
        mensaje: 'solicitud_id es obligatorio y debe ser un UUID válido'
      },
      {
        body: { solicitud_id: 'no-es-uuid', fecha: '2026-12-10', hora: '09:00' },
        mensaje: 'solicitud_id es obligatorio y debe ser un UUID válido'
      },
      {
        body: { solicitud_id: SOLICITUD_ID, fecha: '2026-99-99', hora: '09:00' },
        mensaje: 'La fecha y hora no son válidas'
      }
    ];

    for (const caso of casos) {
      const respuesta = await POST(
        crearPeticion('http://localhost/api/citas', {
          body: cuerpoJson(caso.body)
        })
      );

      expect(respuesta.status).toBe(400);
      expect(await respuesta.json()).toEqual({ error: caso.mensaje });
    }

    expect(llamadasInsert).toHaveLength(0);
  });

  test('acepta un UUID v7 válido', async () => {
    mockCliente.solicitud = crearSolicitud(USUARIO_ID, SOLICITUD_ID_V7);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID_V7,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(llamadasInsert).toEqual([
      {
        solicitud_id: SOLICITUD_ID_V7,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ]);
  });

  test('rechaza con 413 un cuerpo mayor a 8 KB', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00',
          relleno: 'a'.repeat(9 * 1024)
        })
      })
    );

    expect(respuesta.status).toBe(413);
    expect(llamadasInsert).toHaveLength(0);
  });

  test('rechaza con 413 un content-length mayor a 8 KB', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        headers: {
          'content-length': String(9 * 1024)
        },
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(413);
    expect(llamadasInsert).toHaveLength(0);
  });

  test('rechaza con 400 JSON inválido cuando existe sesión', async () => {
    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: '{ json inválido'
      })
    );

    expect(respuesta.status).toBe(400);
    expect(llamadasInsert).toHaveLength(0);
  });

  test('permite cinco POST desde la misma IP y bloquea el sexto', async () => {
    const ip = '10.20.30.40';

    for (let indice = 0; indice < 5; indice += 1) {
      const respuesta = await POST(
        crearPeticion('http://localhost/api/citas', {
          ip,
          body: cuerpoJson({})
        })
      );

      expect(respuesta.status).toBe(400);
    }

    const respuestaBloqueado = await POST(
      crearPeticion('http://localhost/api/citas', {
        ip,
        body: cuerpoJson({})
      })
    );

    expect(respuestaBloqueado.status).toBe(429);
    expect(respuestaBloqueado.headers.get('retry-after')).toBe('60');
    expect(await respuestaBloqueado.json()).toEqual({
      error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.'
    });
  });

  test('otra IP no queda bloqueada por el rate limit anterior', async () => {
    const ipAgotada = '10.20.30.41';
    const otraIp = '10.20.30.42';

    for (let indice = 0; indice < 5; indice += 1) {
      await POST(crearPeticion('http://localhost/api/citas', { ip: ipAgotada, body: cuerpoJson({}) }));
    }

    const bloqueada = await POST(crearPeticion('http://localhost/api/citas', { ip: ipAgotada, body: cuerpoJson({}) }));
    expect(bloqueada.status).toBe(429);

    const libre = await POST(crearPeticion('http://localhost/api/citas', { ip: otraIp, body: cuerpoJson({}) }));
    expect(libre.status).toBe(400);
  });

  test('usa service role solo después de validar la propiedad', async () => {
    process.env.CITAS_INSERT_WITH_SERVICE_ROLE = 'true';

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(201);
    expect(createSupabaseServerClient).toHaveBeenCalledWith({ admin: true });
    expect(mockServicio.from).toHaveBeenCalledWith('citas');
    expect(llamadasInsert).toEqual([
      {
        solicitud_id: SOLICITUD_ID,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ]);
  });

  test('no crea service role ni inserta cuando la solicitud es ajena', async () => {
    process.env.CITAS_INSERT_WITH_SERVICE_ROLE = 'true';
    mockCliente.solicitud = crearSolicitud(OTRO_USUARIO_ID);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(403);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(llamadasInsert).toHaveLength(0);
  });

  test('responde 503 si no se puede crear el cliente service role', async () => {
    process.env.CITAS_INSERT_WITH_SERVICE_ROLE = 'true';
    createSupabaseServerClient.mockReturnValue(null);

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({
      error: 'Servicio de citas no disponible: Supabase no está configurado'
    });
    expect(llamadasInsert).toHaveLength(0);
  });

  test('traduce un error RLS a 403 sin revelar detalles', async () => {
    mockCliente.errorInsert = {
      code: '42501',
      message: 'Detalle secreto de la política RLS'
    };

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    expect(respuesta.status).toBe(403);
    const cuerpo = await respuesta.text();
    expect(JSON.parse(cuerpo)).toEqual({ error: 'No hay permiso para registrar la cita' });
    expect(cuerpo).not.toContain('Detalle secreto');
  });

  test('oculta el mensaje secreto de un error de base de datos', async () => {
    mockCliente.errorInsert = {
      code: 'XX000',
      message: 'Credencial secreta de conexión'
    };

    const espiaConsola = jest.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await POST(
      crearPeticion('http://localhost/api/citas', {
        body: cuerpoJson({
          solicitud_id: SOLICITUD_ID,
          fecha: '2026-12-10',
          hora: '09:00'
        })
      })
    );

    const texto = await respuesta.text();

    expect(respuesta.status).toBe(500);
    expect(texto).not.toContain('Credencial secreta');
    expect(espiaConsola).toHaveBeenCalled();

    espiaConsola.mockRestore();
  });
});

describe('GET /api/citas', () => {
  test('sin sesión responde 401', async () => {
    getServerAuth.mockResolvedValue({
      user: null,
      role: null,
      configured: true
    });

    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(401);
  });

  test('rechaza con 403 una solicitud ajena', async () => {
    mockCliente.solicitud = crearSolicitud(OTRO_USUARIO_ID);

    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: 'No tienes acceso a esta solicitud' });
  });

  test('devuelve las citas de una solicitud propia con fecha y hora', async () => {
    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      citas: [
        {
          id: CITA_ID,
          solicitud_id: SOLICITUD_ID,
          analista_id: null,
          fecha_hora: '2026-12-10T09:00:00',
          fecha: '2026-12-10',
          hora: '09:00'
        }
      ]
    });
  });

  test('un administrador puede consultar una solicitud ajena', async () => {
    getServerAuth.mockResolvedValue({
      user: { id: USUARIO_ID },
      role: ROLES.ADMIN,
      configured: true
    });
    mockCliente.solicitud = crearSolicitud(OTRO_USUARIO_ID);

    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?solicitud_id=${SOLICITUD_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toHaveProperty('citas');
  });

  test('un cliente no puede consultar las citas de otro cliente_id', async () => {
    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?cliente_id=${OTRO_USUARIO_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ error: 'No tienes acceso a esta solicitud' });
  });

  test('un cliente puede consultar su propio cliente_id usando in', async () => {
    mockCliente.solicitudes = [{ id: SOLICITUD_ID }];

    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?cliente_id=${USUARIO_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toHaveProperty('citas');
    expect(mockCliente.from).toHaveBeenCalledWith('citas');
  });

  test('un administrador puede consultar otro cliente_id', async () => {
    getServerAuth.mockResolvedValue({
      user: { id: USUARIO_ID },
      role: ROLES.ADMIN,
      configured: true
    });
    mockCliente.solicitudes = [{ id: SOLICITUD_ID }];

    const respuesta = await GET(
      crearPeticion(`http://localhost/api/citas?cliente_id=${OTRO_USUARIO_ID}`, {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toHaveProperty('citas');
  });

  test('rechaza codigo_cita porque el esquema no lo admite', async () => {
    const respuesta = await GET(
      crearPeticion('http://localhost/api/citas?codigo_cita=ABC-123', {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({
      error: 'El esquema de citas no tiene codigo_cita; utiliza solicitud_id para consultar las citas'
    });
  });

  test('exige solicitud_id o cliente_id', async () => {
    const respuesta = await GET(
      crearPeticion('http://localhost/api/citas', {
        method: 'GET'
      })
    );

    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: 'Debes proporcionar solicitud_id o cliente_id' });
  });

  test('rechaza UUID inválidos en solicitud_id y cliente_id', async () => {
    const respuestas = await Promise.all([
      GET(
        crearPeticion('http://localhost/api/citas?solicitud_id=no-es-uuid', {
          method: 'GET'
        })
      ),
      GET(
        crearPeticion('http://localhost/api/citas?cliente_id=no-es-uuid', {
          method: 'GET'
        })
      )
    ]);

    expect(respuestas[0].status).toBe(400);
    expect(respuestas[1].status).toBe(400);
  });
});
