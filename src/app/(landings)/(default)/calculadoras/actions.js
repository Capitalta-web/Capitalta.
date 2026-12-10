'use server';

import { headers } from 'next/headers';

import { isWithinSize } from '@/utils/http/body';
import { logServerError } from '@/utils/http/serverError';
import { createRateLimiter, getClientIp } from '@/utils/security/rateLimit';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

const LEAD_MAX_BYTES = 8 * 1024;
const COTIZACION_MAX_BYTES = 64 * 1024;
const MAX_AMORTIZATION_ROWS = 600;
const MAX_NOTES_LENGTH = 4000;

const leadLimiter = createRateLimiter({
  limit: 5,
  windowMs: 60 * 1000
});

const cotizacionLimiter = createRateLimiter({
  limit: 10,
  windowMs: 60 * 1000
});

function parseNotes(notas) {
  if (typeof notas !== 'string' || notas.length > MAX_NOTES_LENGTH) return {};

  try {
    const parsed = JSON.parse(notas);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function submitLeadAction(data) {
  const ip = getClientIp({ headers: await headers() });
  const limitResult = leadLimiter.check(`calc-lead:${ip}`);

  if (!limitResult.allowed) {
    return { success: false, error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' };
  }

  if (!isWithinSize(data, LEAD_MAX_BYTES)) {
    return { success: false, error: 'La solicitud es demasiado grande.' };
  }

  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return { success: false, error: 'Error de configuración del servidor (Supabase)' };
  }

  const { email, nombre, apellido, telefono, tipo_cliente, empresa, rfc, monto_solicitado, plazo_meses, tipo_credito, notas } = data;

  if (!email || !nombre || !telefono) {
    return { success: false, error: 'Faltan campos obligatorios (nombre, email, teléfono)' };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return { success: false, error: 'Formato de email inválido' };
  }

  try {
    const { data: lead, error } = await supabase
      .from('leads')
      .insert({
        email,
        nombre,
        apellido: apellido || '',
        telefono,
        tipo_cliente: tipo_cliente || 'PM',
        empresa: empresa || null,
        rfc: rfc || null,
        notas: JSON.stringify({
          empresa,
          rfc,
          monto_solicitado,
          plazo_meses,
          tipo_credito,
          ...parseNotes(notas)
        }),
        estado: 'nuevo'
      })
      .select()
      .single();

    if (error) {
      logServerError('calculadoras/submit-lead', error);
      return { success: false, error: 'No pudimos guardar tu información. Intenta de nuevo.' };
    }

    return { success: true, lead };
  } catch (error) {
    logServerError('calculadoras/submit-lead', error);
    return { success: false, error: 'Error inesperado al procesar la solicitud.' };
  }
}

export async function submitCotizacionAction(data) {
  const ip = getClientIp({ headers: await headers() });
  const limitResult = cotizacionLimiter.check(`calc-cotizacion:${ip}`);

  if (!limitResult.allowed) {
    return { success: false, error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' };
  }

  if (!isWithinSize(data, COTIZACION_MAX_BYTES)) {
    return { success: false, error: 'La solicitud es demasiado grande.' };
  }

  const supabase = createSupabaseServerClient();

  if (!supabase) {
    return { success: false, error: 'Error de configuración del servidor (Supabase)' };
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
  } = data;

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
    return { success: false, error: 'Faltan datos de la cotización para guardar el registro.' };
  }

  if (tablaAmortizacion.length > MAX_AMORTIZATION_ROWS) {
    return { success: false, error: 'La tabla de amortización excede el límite permitido.' };
  }

  try {
    const { data: cotizacion, error } = await supabase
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
      logServerError('calculadoras/submit-cotizacion', error);
      return { success: false, error: 'Error al guardar la cotización.' };
    }

    return { success: true, cotizacion };
  } catch (error) {
    logServerError('calculadoras/submit-cotizacion', error);
    return { success: false, error: 'Error inesperado al guardar la cotización.' };
  }
}
