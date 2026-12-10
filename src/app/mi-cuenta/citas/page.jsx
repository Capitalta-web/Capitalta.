'use client';

import { useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Grid from '@mui/material/Grid';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import Paper from '@mui/material/Paper';
import CircularProgress from '@mui/material/CircularProgress';

import ContainerWrapper from '@/components/ContainerWrapper';
import { createSupabaseBrowserClient } from '@/utils/supabaseClient';
import { SELECT_CITAS, esUuid, separarFechaHora, formatoFechaCita, instanteCita } from '@/utils/citasEsquema';

export default function MisCitasPage() {
  const [citas, setCitas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [filtro, setFiltro] = useState('todas');

  useEffect(() => {
    const fetchCitas = async () => {
      setLoading(true);
      setCitas([]);

      const supabase = createSupabaseBrowserClient();

      if (!supabase) {
        setLoading(false);
        return;
      }

      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (!session) {
        setLoading(false);
        return;
      }

      setUser(session.user);

      const userId = session.user.id;

      if (!esUuid(userId)) {
        console.error('[mi-cuenta/citas]', { code: 'INVALID_USER_ID' });
        setLoading(false);
        return;
      }

      const { data: solicitudes, error: errorSolicitudes } = await supabase.from('solicitudes').select('id').eq('cliente_id', userId);

      if (errorSolicitudes) {
        console.error('[mi-cuenta/citas]', { code: errorSolicitudes.code });
        setCitas([]);
        setLoading(false);
        return;
      }

      const solicitudIds = (solicitudes || []).map(({ id }) => id).filter((id) => esUuid(id));

      let consultaCitas = supabase.from('citas').select(SELECT_CITAS);

      if (solicitudIds.length > 0) {
        consultaCitas = consultaCitas.or(`solicitud_id.in.(${solicitudIds.join(',')}),analista_id.eq.${userId}`);
      } else {
        consultaCitas = consultaCitas.eq('analista_id', userId);
      }

      const { data: citasObtenidas, error: errorCitas } = await consultaCitas.order('fecha_hora', {
        ascending: false
      });

      if (errorCitas) {
        console.error('[mi-cuenta/citas]', { code: errorCitas.code });
        setCitas([]);
        setLoading(false);
        return;
      }

      const citasEnriquecidas = (citasObtenidas || []).map((cita) => {
        const { fecha, hora } = separarFechaHora(cita.fecha_hora);

        return {
          ...cita,
          fecha,
          hora
        };
      });

      setCitas(citasEnriquecidas);
      setLoading(false);
    };

    fetchCitas();
  }, []);

  const citasFiltradas = useMemo(() => {
    const ahora = new Date();

    if (filtro === 'futuras') {
      return citas.filter((cita) => {
        const instante = instanteCita(cita.fecha_hora);
        return instante !== null && instante >= ahora;
      });
    }

    if (filtro === 'pasadas') {
      return citas.filter((cita) => {
        const instante = instanteCita(cita.fecha_hora);
        return instante !== null && instante < ahora;
      });
    }

    return citas;
  }, [citas, filtro]);

  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <Typography variant="h5">Inicia sesión para ver tus citas</Typography>
        <Button variant="contained" href="/auth/login/1">
          Ir al Login
        </Button>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        bgcolor: 'grey.50',
        minHeight: '100vh',
        py: { xs: 5, sm: 7 }
      }}
    >
      <ContainerWrapper>
        <Grid container spacing={4}>
          <Grid item xs={12} md={4}>
            <Stack spacing={2.5}>
              <Typography variant="overline" sx={{ letterSpacing: 1 }}>
                Mi cuenta
              </Typography>
              <Typography variant="h3">Citas presenciales</Typography>
              <Typography variant="body1" sx={{ color: 'text.secondary' }}>
                Aquí puedes consultar tus citas presenciales para firma de contrato y entrega de garantías, así como descargar tu
                comprobante con instrucciones detalladas.
              </Typography>
              <Stack spacing={1.5}>
                <Typography variant="subtitle2">Instrucciones para tu cita</Typography>
                <Stack component="ul" sx={{ pl: 3, m: 0, gap: 0.5 }}>
                  <Typography component="li" variant="body2">
                    Llega 10 minutos antes de la hora programada.
                  </Typography>
                  <Typography component="li" variant="body2">
                    Lleva identificación oficial vigente.
                  </Typography>
                  <Typography component="li" variant="body2">
                    Presenta comprobante de domicilio reciente.
                  </Typography>
                  <Typography component="li" variant="body2">
                    Lleva la documentación del inmueble y avalúo, si aplica.
                  </Typography>
                  <Typography component="li" variant="body2">
                    Lleva una copia impresa o digital de tu cotización.
                  </Typography>
                </Stack>
              </Stack>
              <Button variant="contained" color="primary" href="/mi-cuenta/citas/nueva">
                Agendar nueva cita
              </Button>
            </Stack>
          </Grid>
          <Grid item xs={12} md={8}>
            <Stack spacing={3}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
                <Typography variant="h5">Historial de citas</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant={filtro === 'todas' ? 'contained' : 'outlined'} onClick={() => setFiltro('todas')}>
                    Todas
                  </Button>
                  <Button size="small" variant={filtro === 'futuras' ? 'contained' : 'outlined'} onClick={() => setFiltro('futuras')}>
                    Futuras
                  </Button>
                  <Button size="small" variant={filtro === 'pasadas' ? 'contained' : 'outlined'} onClick={() => setFiltro('pasadas')}>
                    Pasadas
                  </Button>
                </Stack>
              </Stack>

              <TableContainer component={Paper}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Solicitud</TableCell>
                      <TableCell>Fecha</TableCell>
                      <TableCell align="right">Acciones</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {citasFiltradas.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3}>
                          <Typography variant="body2" sx={{ color: 'text.secondary', py: 3, textAlign: 'center' }}>
                            Aún no tienes citas registradas. Agenda tu primera cita después de que tu crédito sea aprobado.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    )}
                    {citasFiltradas.map((cita) => (
                      <TableRow key={cita.id}>
                        <TableCell>
                          <Typography variant="body2" title={cita.solicitud_id}>
                            {cita.solicitud_id?.slice(0, 8)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2">{formatoFechaCita(cita.fecha)}</Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {cita.hora}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Button size="small" variant="outlined">
                            Comprobante
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Stack>
          </Grid>
        </Grid>
      </ContainerWrapper>
    </Box>
  );
}
