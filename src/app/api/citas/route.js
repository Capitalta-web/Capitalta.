import { NextResponse } from 'next/server';

import { isUuid } from '@/utils/documentos/paths';
import { readJsonBody } from '@/utils/http/body';
import { serverErrorResponse } from '@/utils/http/serverError';
import { createRateLimiter, getClientIp, rateLimitHeaders } from '@/utils/security/rateLimit';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

const MAX_BODY_BYTES = 8 * 1024;

const citasLimiter = createRateLimiter({
  limit: 5,
  windowMs: 60 * 1000
});

function trimString(value, maxLength) {
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function normalizeOptionalUuid(value) {
  return isUuid(value) ? value : null;
}

export async function POST(request) {
  const ip = getClientIp(request);
  const limitResult = citasLimiter.check(`citas:${ip}`);

  if (!limitResult.allowed) {
    return NextResponse.json(
      { error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' },
      { status: 429, headers: rateLimitHeaders(limitResult) }
    );
  }

  const bodyResult = await readJsonBody(request, { maxBytes: MAX_BODY_BYTES });

  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const body = bodyResult.data;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Cuerpo de la solicitud inválido' }, { status: 400 });
  }

  const sucursalId = trimString(body.sucursal_id, 40);
  const fecha = trimString(body.fecha, 10);
  const hora = trimString(body.hora, 5);
  const nombreCliente = trimString(body.nombre_cliente, 120);
  const email = trimString(body.email, 254);
  const telefono = trimString(body.telefono, 30);
  const codigoCita = trimString(body.codigo_cita, 40);
  const clienteId = normalizeOptionalUuid(body.cliente_id);
  const solicitudId = normalizeOptionalUuid(body.solicitud_id);

  if (!sucursalId || !fecha || !hora || !nombreCliente || !codigoCita) {
    return NextResponse.json({ error: 'Faltan campos obligatorios' }, { status: 400 });
  }

  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json(
      {
        cita: {
          id: 'mock-id',
          status: 'mock-confirmada',
          sucursal_id: sucursalId.toLowerCase(),
          fecha,
          hora,
          nombre_cliente: nombreCliente,
          email,
          telefono,
          codigo_cita: codigoCita,
          cliente_id: clienteId,
          solicitud_id: solicitudId
        }
      },
      { status: 201 }
    );
  }

  try {
    const { data, error } = await supabase
      .from('citas')
      .insert({
        sucursal_id: sucursalId.toLowerCase(),
        fecha,
        hora,
        nombre_cliente: nombreCliente,
        email,
        telefono,
        codigo_cita: codigoCita,
        status: 'programada',
        cliente_id: clienteId,
        solicitud_id: solicitudId
      })
      .select()
      .single();

    if (error) {
      return serverErrorResponse('api/citas', error);
    }

    return NextResponse.json({ cita: data }, { status: 201 });
  } catch (error) {
    return serverErrorResponse('api/citas', error);
  }
}

export async function GET(request) {
  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ error: 'Supabase no está configurado' }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const clienteId = searchParams.get('cliente_id');
  const codigoCita = searchParams.get('codigo_cita');

  if (clienteId) {
    return NextResponse.json({ error: 'Búsqueda por ID no implementada en MVP' }, { status: 501 });
  }

  if (codigoCita) {
    try {
      const { data, error } = await supabase.from('citas').select('*').eq('codigo_cita', codigoCita).single();

      if (error) {
        return serverErrorResponse('api/citas', error);
      }

      return NextResponse.json({ cita: data }, { status: 200 });
    } catch (error) {
      return serverErrorResponse('api/citas', error);
    }
  }

  return NextResponse.json({ error: 'Parámetros insuficientes' }, { status: 400 });
}
