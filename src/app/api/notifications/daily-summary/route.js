/**
 * Daily Summary Notification
 * Sends a daily summary of solicitudes to admin (9:00 AM)
 */

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { getAdminContext } from '@/utils/buro/server-auth';
import { formatZonedDate, getZonedDayRange, isCronRequest } from '@/utils/cron';
import { logServerError, serverErrorResponse } from '@/utils/http/serverError';
import { emailTemplates } from '@/utils/notifications/emailService';
import { sendEmail } from '@/utils/nodemailer';

export async function POST(request) {
  if (!isCronRequest(request)) {
    const context = await getAdminContext();
    if (context.error) {
      return Response.json({ error: context.error }, { status: context.status });
    }
  }

  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch (error) {
            logServerError('api/notifications/daily-summary', error);
          }
        }
      }
    });

    const { start, end, ymd } = getZonedDayRange(new Date());
    const today = formatZonedDate(new Date());

    const { data: solicitudes, error: fetchError } = await supabase
      .from('solicitudes')
      .select('*')
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString());

    if (fetchError) throw fetchError;

    const pendientes = solicitudes?.filter((s) => s.status === 'pendiente').length || 0;
    const aprobadas = solicitudes?.filter((s) => s.status === 'aprobada').length || 0;
    const rechazadas = solicitudes?.filter((s) => s.status === 'rechazada').length || 0;
    const totalMonto = solicitudes?.reduce((sum, s) => sum + (s.monto_solicitado || 0), 0) || 0;

    const adminEmail = process.env.GOOGLE_EMAIL || 'contacto@capitalta.mx';

    const htmlContent = emailTemplates.dailySummary({
      pendientes,
      aprobadas,
      rechazadas,
      totalMonto
    });

    const response = await sendEmail({
      to: adminEmail,
      subject: `📊 Resumen Diario de Solicitudes - ${today}`,
      html: htmlContent
    });

    if (!response?.success) {
      throw new Error('Failed to send summary email');
    }

    return Response.json({
      success: true,
      message: 'Daily summary sent successfully',
      timestamp: new Date().toISOString(),
      data: {
        pendientes,
        aprobadas,
        rechazadas,
        totalMonto,
        total: solicitudes?.length || 0,
        day: ymd
      }
    });
  } catch (error) {
    return serverErrorResponse('api/notifications/daily-summary', error);
  }
}
