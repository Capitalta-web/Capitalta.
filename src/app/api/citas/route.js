import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/utils/supabaseClient';
import { SELECT_CITAS, combinarFechaHora, esUuid, separarFechaHora } from '@/utils/citasEsquema';

const ERROR_SIN_SUPABASE = 'Servicio de citas no disponible: Supabase no está configurado';

function respuestaCita(cita) {
  const { fecha, hora } = separarFechaHora(cita.fecha_hora);

  return {
    ...cita,
    fecha,
    hora
  };
}

export async function POST(request) {
  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ error: ERROR_SIN_SUPABASE }, { status: 503 });
  }

  try {
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'El cuerpo de la solicitud debe ser JSON válido' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'El cuerpo de la solicitud debe ser un objeto JSON válido' }, { status: 400 });
    }

    const { solicitud_id, fecha, hora, fecha_hora, analista_id } = body;

    if (!solicitud_id || !esUuid(solicitud_id)) {
      return NextResponse.json({ error: 'solicitud_id es obligatorio y debe ser un UUID válido' }, { status: 400 });
    }

    if (analista_id !== undefined && analista_id !== null && !esUuid(analista_id)) {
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

    const nuevaCita = {
      solicitud_id,
      fecha_hora: fechaHora
    };

    if (analista_id !== undefined && analista_id !== null) {
      nuevaCita.analista_id = analista_id;
    }

    const { data, error } = await supabase.from('citas').insert(nuevaCita).select(SELECT_CITAS).single();

    if (error) {
      console.error('[api/citas]', { code: error.code });

      const mensaje = error.message?.toLowerCase() || '';

      if (error.code === '42501' || mensaje.includes('row-level security') || mensaje.includes('rls')) {
        return NextResponse.json({ error: 'No hay permiso para registrar la cita' }, { status: 403 });
      }

      return NextResponse.json({ error: 'No se pudo guardar la cita' }, { status: 500 });
    }

    return NextResponse.json({ cita: respuestaCita(data) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'No se pudo guardar la cita' }, { status: 500 });
  }
}

export async function GET(request) {
  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ error: ERROR_SIN_SUPABASE }, { status: 503 });
  }

  try {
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

      const { data, error } = await supabase
        .from('citas')
        .select(SELECT_CITAS)
        .eq('solicitud_id', solicitudId)
        .order('fecha_hora', { ascending: false });

      if (error) {
        console.error('[api/citas]', { code: error.code });
        return NextResponse.json({ error: 'No se pudieron obtener las citas' }, { status: 500 });
      }

      return NextResponse.json({ citas: data.map(respuestaCita) }, { status: 200 });
    }

    if (clienteId) {
      if (!esUuid(clienteId)) {
        return NextResponse.json({ error: 'cliente_id debe ser un UUID válido' }, { status: 400 });
      }

      const { data: solicitudes, error: errorSolicitudes } = await supabase.from('solicitudes').select('id').eq('cliente_id', clienteId);

      if (errorSolicitudes) {
        console.error('[api/citas]', { code: errorSolicitudes.code });
        return NextResponse.json({ error: 'No se pudieron obtener las citas' }, { status: 500 });
      }

      const solicitudIds = solicitudes.map(({ id }) => id);

      if (solicitudIds.length === 0) {
        return NextResponse.json({ citas: [] }, { status: 200 });
      }

      const { data, error } = await supabase
        .from('citas')
        .select(SELECT_CITAS)
        .in('solicitud_id', solicitudIds)
        .order('fecha_hora', { ascending: false });

      if (error) {
        console.error('[api/citas]', { code: error.code });
        return NextResponse.json({ error: 'No se pudieron obtener las citas' }, { status: 500 });
      }

      return NextResponse.json({ citas: data.map(respuestaCita) }, { status: 200 });
    }

    return NextResponse.json({ error: 'Debes proporcionar solicitud_id o cliente_id' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'No se pudieron obtener las citas' }, { status: 500 });
  }
}
