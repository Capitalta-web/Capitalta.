/**
 * Weekly Summary Notification
 * Sends a weekly summary of solicitudes to admin (Monday 8:00 AM)
 */

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { getAdminContext } from '@/utils/buro/server-auth';
import { formatZonedDate, getZonedWeekRange, isCronRequest } from '@/utils/cron';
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
            logServerError('api/notifications/weekly-summary', error);
          }
        }
      }
    });

    const { start, end } = getZonedWeekRange(new Date());

    const { data: solicitudes, error: fetchError } = await supabase
      .from('solicitudes')
      .select('*')
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString());

    if (fetchError) throw fetchError;

    const { data: profiles, error: profileError } = await supabase.from('profiles').select('*').eq('role', 'cliente');

    if (profileError) throw profileError;

    const totalSolicitudes = solicitudes?.length || 0;
    const aprobadas = solicitudes?.filter((s) => s.status === 'aprobada').length || 0;
    const tasaAprobacion = totalSolicitudes > 0 ? Math.round((aprobadas / totalSolicitudes) * 100) : 0;
    const totalClientes = profiles?.length || 0;

    const adminEmail = process.env.GOOGLE_EMAIL || 'contacto@capitalta.mx';

    const htmlContent = emailTemplates.weeklySummary({
      totalSolicitudes,
      aprobadas,
      tasaAprobacion,
      totalClientes
    });

    const response = await sendEmail({
      to: adminEmail,
      subject: `📈 Resumen Semanal de Solicitudes - Semana del ${formatZonedDate(start)}`,
      html: htmlContent
    });

    if (!response?.success) {
      throw new Error('Failed to send summary email');
    }

    return Response.json({
      success: true,
      message: 'Weekly summary sent successfully',
      timestamp: new Date().toISOString(),
      data: {
        weekStart: formatZonedDate(start),
        weekEnd: formatZonedDate(end),
        totalSolicitudes,
        aprobadas,
        tasaAprobacion,
        totalClientes
      }
    });
  } catch (error) {
    return serverErrorResponse('api/notifications/weekly-summary', error);
  }
}
