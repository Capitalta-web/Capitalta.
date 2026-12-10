import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import Alert from '@mui/material/Alert';
import Link from 'next/link';

import { notFound } from 'next/navigation';
import ContainerWrapper from '@/components/ContainerWrapper';
import { createSupabaseServerClient } from '@/utils/supabaseClient';
import { separarFechaHora, formatoFechaCita } from '@/utils/citasEsquema';

export const dynamic = 'force-dynamic';

export default async function CitasAdminPage({ searchParams }) {
  const token = searchParams?.token;
  const expectedToken = process.env.ADMIN_CITAS_TOKEN;

  if (expectedToken && token !== expectedToken) {
    notFound();
  }

  const supabase = createSupabaseServerClient({ admin: true });

  if (!supabase) {
    notFound();
  }

  const { data, error } = await supabase
    .from('citas')
    .select('id, solicitud_id, analista_id, fecha_hora')
    .order('fecha_hora', { ascending: false });

  if (error) {
    console.error('[admin/citas]', { code: error.code });
  }

  const citas = data || [];

  return (
    <Box
      sx={{
        bgcolor: 'grey.50',
        minHeight: '100vh',
        py: { xs: 5, sm: 7 }
      }}
    >
      <ContainerWrapper>
        <Stack spacing={4}>
          <Stack spacing={1.5}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="overline" sx={{ letterSpacing: 1 }}>
                Admin
              </Typography>
              <Button component={Link} href={`/admin/leads?token=${token}`} variant="outlined" size="small">
                Ir a Chats & Leads
              </Button>
            </Box>
            <Typography variant="h3">Citas presenciales</Typography>
            <Typography variant="body1" sx={{ color: 'text.secondary', maxWidth: 720 }}>
              Vista interna para revisar las citas presenciales agendadas a través del asistente virtual y del portal de Mi Cuenta.
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Para acceder, utiliza la URL con el parámetro de seguridad configurado en ADMIN_CITAS_TOKEN.
            </Typography>
          </Stack>

          {error && <Alert severity="error">No se pudieron cargar las citas. Intenta de nuevo más tarde.</Alert>}

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Fecha</TableCell>
                  <TableCell>Hora</TableCell>
                  <TableCell>Solicitud</TableCell>
                  <TableCell>Analista</TableCell>
                  <TableCell>ID de cita</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {citas.length === 0 && !error && (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        Aún no hay citas registradas en la base de datos.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
                {citas.map((cita) => {
                  const { fecha, hora } = separarFechaHora(cita.fecha_hora);

                  return (
                    <TableRow key={cita.id}>
                      <TableCell>
                        <Typography variant="body2">{fecha ? formatoFechaCita(fecha) : '-'}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{hora || '-'}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{cita.solicitud_id || '-'}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{cita.analista_id || 'Sin asignar'}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{cita.id || '-'}</Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      </ContainerWrapper>
    </Box>
  );
}
