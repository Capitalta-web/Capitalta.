import { NextResponse } from 'next/server';

import { isUuid } from '@/utils/documentos/paths';
import { readJsonBody } from '@/utils/http/body';
import { serverErrorResponse } from '@/utils/http/serverError';
import { createRateLimiter, getClientIp, rateLimitHeaders } from '@/utils/security/rateLimit';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_AMORTIZATION_ROWS = 600;

const cotizacionesLimiter = createRateLimiter({
  limit: 10,
  windowMs: 60 * 1000
});

export async function POST(request) {
  const ip = getClientIp(request);
  const limitResult = cotizacionesLimiter.check(`cotizaciones:${ip}`);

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

  const {
    lead_id: leadId,
    monto,
    plazo,
    tasa_anual: tasaAnual,
    pago_mensual: pagoMensual,
    interes_total: interesTotal,
    total_a_pagar: totalAPagar,
    tabla_amortizacion: tablaAmortizacion
  } = body;

  if (
    !leadId ||
    !monto ||
    !plazo ||
    !tasaAnual ||
    !pagoMensual ||
    !interesTotal ||
    !totalAPagar ||
    !Array.isArray(tablaAmortizacion) ||
    tablaAmortizacion.length === 0
  ) {
    return NextResponse.json({ error: 'Faltan campos obligatorios de la cotización' }, { status: 400 });
  }

  if (!isUuid(leadId)) {
    return NextResponse.json({ error: 'El lead_id no es válido' }, { status: 400 });
  }

  if (tablaAmortizacion.length > MAX_AMORTIZATION_ROWS) {
    return NextResponse.json({ error: 'La tabla de amortización excede el límite permitido' }, { status: 400 });
  }

  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({ error: 'Supabase no está configurado' }, { status: 500 });
  }

  try {
    const { data, error } = await supabase
      .from('cotizaciones')
      .insert({
        lead_id: leadId,
        monto,
        plazo,
        tasa_anual: tasaAnual,
        pago_mensual: pagoMensual,
        interes_total: interesTotal,
        total_a_pagar: totalAPagar,
        tabla_amortizacion: tablaAmortizacion
      })
      .select()
      .single();

    if (error) {
      return serverErrorResponse('api/cotizaciones', error);
    }

    return NextResponse.json({ cotizacion: data }, { status: 201 });
  } catch (error) {
    return serverErrorResponse('api/cotizaciones', error);
  }
}
