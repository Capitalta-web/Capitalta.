import { NextResponse } from 'next/server';

import { requireApiUser } from '@/utils/auth/apiGuards';
import { ROLES } from '@/utils/auth/roles';
import { createUserSupabaseClient } from '@/utils/auth/userClient';
import { SELECT_CITAS, combinarFechaHora, esUuid, separarFechaHora } from '@/utils/citasEsquema';
import { readJsonBody } from '@/utils/http/body';
import { serverErrorResponse } from '@/utils/http/serverError';
import { createRateLimiter, getClientIp, rateLimitHeaders } from '@/utils/security/rateLimit';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

const ERROR_SIN_SUPABASE = 'Servicio de citas no disponible: Supabase no está configurado';

const MAX_BODY_BYTES = 8 * 1024;

const citasLimiter = createRateLimiter({
  limit: 5,
  windowMs: 60 * 1000
});

function respuestaCita(cita) {
  const { fecha, hora } = separarFechaHora(cita.fecha_hora);

  return {
    ...cita,
    fecha,
    hora
  };
}

async function verificarSolicitud(client, solicitudId, user, role) {
  const { data: solicitud, error } = await client.from('solicitudes').select('id, cliente_id').eq('id', solicitudId).maybeSingle();

  if (error) {
    return {
      ok: false,
      response: serverErrorResponse('api/citas', error)
    };
  }

  if (!solicitud || (role !== ROLES.ADMIN && solicitud.cliente_id !== user.id)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'No tienes acceso a esta solicitud' }, { status: 403 })
    };
  }

  return { ok: true };
}

export async function POST(request) {
  const rateLimit = citasLimiter.check(`citas:${getClientIp(request)}`);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' },
      { status: 429, headers: rateLimitHeaders(rateLimit) }
    );
  }

  // El tamaño y el formato del cuerpo se revisan antes de la sesión (igual que en main/#5),
  // para que un cuerpo enorme o inválido se rechace con 413/400 sin consultar la sesión.
  const bodyResult = await readJsonBody(request, { maxBytes: MAX_BODY_BYTES });

  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  try {
    const auth = await requireApiUser();

    if (!auth.ok) {
      return auth.response;
    }

    const { user, role } = auth;
    const { solicitud_id, fecha, hora, fecha_hora, analista_id } = bodyResult.data;

    if (!solicitud_id || !esUuid(solicitud_id)) {
      return NextResponse.json({ error: 'solicitud_id es obligatorio y debe ser un UUID válido' }, { status: 400 });
    }

    if (role === ROLES.ADMIN && analista_id !== undefined && analista_id !== null && !esUuid(analista_id)) {
      return NextResponse.json({ error: 'analista_id debe ser un UUID válido' }, { status: 400 });
    }

    let fechaHora;

    if (fecha_hora !== undefined && fecha_hora !== null) {
      const combinacion = combinarFechaHora(fecha_hora, fecha_hora);
      fechaHora = combinacion.ok ? combinacion.fechaHora : null;
    } else {
      const combinacion = combinarFechaHora(fecha, hora);
      fechaHora = combinacion.ok ? combinacion.fechaHora : null;
    }

    if (!fechaHora) {
      return NextResponse.json({ error: 'La fecha y hora no son válidas' }, { status: 400 });
    }

    const client = await createUserSupabaseClient();

    if (!client) {
      return NextResponse.json({ error: ERROR_SIN_SUPABASE }, { status: 503 });
    }

    const verificacion = await verificarSolicitud(client, solicitud_id, user, role);

    if (!verificacion.ok) {
      return verificacion.response;
    }

    const nuevaCita = {
      solicitud_id,
      fecha_hora: fechaHora
    };

    if (role === ROLES.ADMIN && analista_id !== undefined && analista_id !== null) {
      nuevaCita.analista_id = analista_id;
    }

    let insertClient = client;

    if (process.env.CITAS_INSERT_WITH_SERVICE_ROLE === 'true') {
      // Se usa service role solo después de validar la sesión y la propiedad, porque producción puede no tener política INSERT.
      insertClient = createSupabaseServerClient({ admin: true });

      if (!insertClient) {
        return NextResponse.json({ error: ERROR_SIN_SUPABASE }, { status: 503 });
      }
    }

    const { data, error } = await insertClient.from('citas').insert(nuevaCita).select(SELECT_CITAS).single();

    if (error) {
      console.error('[api/citas]', { code: error.code });

      const mensaje = error.message?.toLowerCase() || '';

      if (error.code === '42501' || mensaje.includes('row-level security')) {
        return NextResponse.json({ error: 'No hay permiso para registrar la cita' }, { status: 403 });
      }

      return serverErrorResponse('api/citas', error);
    }

    return NextResponse.json({ cita: respuestaCita(data) }, { status: 201 });
  } catch (error) {
    return serverErrorResponse('api/citas', error);
  }
}

export async function GET(request) {
  try {
    const auth = await requireApiUser();

    if (!auth.ok) {
      return auth.response;
    }

    const { user, role } = auth;
    const client = await createUserSupabaseClient();

    if (!client) {
      return NextResponse.json({ error: ERROR_SIN_SUPABASE }, { status: 503 });
    }

    const { searchParams } = new URL(request.url);
    const solicitudId = searchParams.get('solicitud_id');
    const codigoCita = searchParams.get('codigo_cita');
    const clienteId = searchParams.get('cliente_id');

    if (codigoCita) {
      return NextResponse.json(
        {
          error: 'El esquema de citas no tiene codigo_cita; utiliza solicitud_id para consultar las citas'
        },
        { status: 400 }
      );
    }

    if (solicitudId) {
      if (!esUuid(solicitudId)) {
        return NextResponse.json({ error: 'solicitud_id debe ser un UUID válido' }, { status: 400 });
      }

      const verificacion = await verificarSolicitud(client, solicitudId, user, role);

      if (!verificacion.ok) {
        return verificacion.response;
      }

      const { data, error } = await client
        .from('citas')
        .select(SELECT_CITAS)
        .eq('solicitud_id', solicitudId)
        .order('fecha_hora', { ascending: false });

      if (error) {
        return serverErrorResponse('api/citas', error);
      }

      return NextResponse.json({ citas: data.map(respuestaCita) }, { status: 200 });
    }

    if (clienteId) {
      if (!esUuid(clienteId)) {
        return NextResponse.json({ error: 'cliente_id debe ser un UUID válido' }, { status: 400 });
      }

      if (role !== ROLES.ADMIN && clienteId !== user.id) {
        return NextResponse.json({ error: 'No tienes acceso a esta solicitud' }, { status: 403 });
      }

      const { data: solicitudes, error: errorSolicitudes } = await client.from('solicitudes').select('id').eq('cliente_id', clienteId);

      if (errorSolicitudes) {
        return serverErrorResponse('api/citas', errorSolicitudes);
      }

      const solicitudIds = solicitudes.map(({ id }) => id);

      if (solicitudIds.length === 0) {
        return NextResponse.json({ citas: [] }, { status: 200 });
      }

      const { data, error } = await client
        .from('citas')
        .select(SELECT_CITAS)
        .in('solicitud_id', solicitudIds)
        .order('fecha_hora', { ascending: false });

      if (error) {
        return serverErrorResponse('api/citas', error);
      }

      return NextResponse.json({ citas: data.map(respuestaCita) }, { status: 200 });
    }

    return NextResponse.json({ error: 'Debes proporcionar solicitud_id o cliente_id' }, { status: 400 });
  } catch (error) {
    return serverErrorResponse('api/citas', error);
  }
}
