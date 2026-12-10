/**
 * Test Email Endpoint
 * Use this to verify email configuration is working
 */

import { getAdminContext } from '@/utils/buro/server-auth';
import { sendEmail } from '@/utils/nodemailer';
import { serverErrorResponse } from '@/utils/http/serverError';

export async function POST(request) {
  // Solo administradores
  const context = await getAdminContext();
  if (context.error) {
    return new Response(JSON.stringify({ error: context.error }), {
      status: context.status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    const { to } = await request.json();

    if (!to) {
      return new Response(JSON.stringify({ error: 'Missing email address in "to" field' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const result = await sendEmail({
      to: to,
      subject: '🧪 Test Email - Capitalta SMTP Configuration',
      html: `
          <html>
            <body style="font-family: Arial, sans-serif; color: #333;">
              <div style="max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; text-align: center;">
                  <h1 style="margin: 0;">🧪 Email Test Successful!</h1>
                </div>

                <div style="padding: 20px;">
                  <p>¡Felicidades! 🎉</p>

                  <p>Tu configuración de Google Workspace SMTP está funcionando correctamente.</p>

                  <div style="background: #d4edda; padding: 15px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #28a745;">
                    <p style="margin: 0; color: #155724;">
                      ✅ <strong>Email enviado desde:</strong> contacto@capitalta.mx<br>
                      ✅ <strong>SMTP Host:</strong> smtp.gmail.com:465<br>
                      ✅ <strong>Autenticación:</strong> App Password funcionando
                    </p>
                  </div>

                  <p style="margin-top: 20px; font-size: 14px; color: #666;">
                    Puedes proceder con la integración de notificaciones de solicitudes de crédito.
                  </p>

                  <p style="color: #999; font-size: 12px; margin-top: 20px;">
                    Capitalta © ${new Date().getFullYear()}. Todos los derechos reservados.
                  </p>
                </div>
              </div>
            </body>
          </html>
        `
    });

    return new Response(JSON.stringify(result), {
      status: result?.success ? 200 : 502,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    console.error('Error in test-email:', err);
    return serverErrorResponse('api/notifications/test-email', err);
  }
}
