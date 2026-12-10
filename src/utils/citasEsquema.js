export const ZONA_CITAS = 'America/Mexico_City';

export const SELECT_CITAS = 'id, solicitud_id, analista_id, fecha_hora';

const REGLAS_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGLAS_HORA = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
const REGLAS_FECHA_HORA = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

export function esUuid(valor) {
  if (typeof valor !== 'string') return false;

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(valor);
}

function fechaValida(fecha) {
  if (typeof fecha !== 'string') return false;

  const coincidencia = REGLAS_FECHA.exec(fecha);
  if (!coincidencia) return false;

  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));

  return fechaUtc.getUTCFullYear() === anio && fechaUtc.getUTCMonth() === mes - 1 && fechaUtc.getUTCDate() === dia;
}

function horaValida(hora) {
  if (typeof hora !== 'string') return false;

  const coincidencia = REGLAS_HORA.exec(hora);
  if (!coincidencia) return false;

  const horas = Number(coincidencia[1]);
  const minutos = Number(coincidencia[2]);
  const segundos = coincidencia[3] === undefined ? 0 : Number(coincidencia[3]);

  return horas <= 23 && minutos <= 59 && segundos <= 59;
}

function partesEnZona(valor, zona = ZONA_CITAS) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });

  return Object.fromEntries(
    formatter
      .formatToParts(valor)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value])
  );
}

function tieneZonaHoraria(valor) {
  if (typeof valor !== 'string') return false;

  return /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(valor);
}

// Postgres/PostgREST puede devolver 'YYYY-MM-DD HH:MM:SS+00' (espacio y offset corto).
function aIsoParseable(valor) {
  let v = valor.trim().replace(' ', 'T');
  v = v.replace(/([+-]\d{2})$/, '$1:00');
  return v;
}

function normalizarFechaHoraConZona(valor) {
  const fecha = new Date(aIsoParseable(valor));

  if (Number.isNaN(fecha.getTime())) return null;

  const partes = partesEnZona(fecha);
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}:${partes.second}`;
}

export function combinarFechaHora(fecha, hora) {
  const invalida = { ok: false, error: 'La fecha y hora deben tener el formato YYYY-MM-DD y HH:MM (24 h) y ser válidas.' };

  // Caso 1: llega un fecha_hora combinado en el primer argumento y no hay hora aparte.
  const combinado = typeof fecha === 'string' && (hora === undefined || hora === null || hora === '') ? fecha.trim() : null;
  // Caso 2: compatibilidad: el mismo combinado repetido en ambos argumentos.
  const combinadoRepetido =
    typeof fecha === 'string' && typeof hora === 'string' && fecha.trim() === hora.trim() && /[T ]\d{2}:\d{2}/.test(fecha)
      ? fecha.trim()
      : null;
  const valorCombinado = combinado ?? combinadoRepetido;

  if (valorCombinado !== null) {
    const { fecha: f, hora: h } = separarFechaHora(valorCombinado);
    if (!f || !h) return invalida;

    const segundos = /:\d{2}:(\d{2})/.exec(valorCombinado)?.[1] ?? '00';
    return { ok: true, fechaHora: `${f}T${h}:${segundos}` };
  }

  if (!fechaValida(fecha) || !horaValida(hora)) {
    return invalida;
  }

  const [, horas, minutos, segundos] = REGLAS_HORA.exec(hora);

  return {
    ok: true,
    fechaHora: `${fecha}T${horas}:${minutos}:${segundos ?? '00'}`
  };
}

export function separarFechaHora(valor) {
  if (typeof valor !== 'string' || valor.trim() === '') {
    return { fecha: null, hora: null };
  }

  if (tieneZonaHoraria(valor)) {
    const fechaHora = normalizarFechaHoraConZona(valor);

    if (!fechaHora) return { fecha: null, hora: null };

    return {
      fecha: fechaHora.slice(0, 10),
      hora: fechaHora.slice(11, 16)
    };
  }

  const coincidencia = REGLAS_FECHA_HORA.exec(valor.trim());
  if (!coincidencia) return { fecha: null, hora: null };

  const [, anio, mes, dia, horas, minutos] = coincidencia;
  const fecha = `${anio}-${mes}-${dia}`;

  if (!fechaValida(fecha) || Number(horas) > 23 || Number(minutos) > 59) {
    return { fecha: null, hora: null };
  }

  return {
    fecha,
    hora: `${horas}:${minutos}`
  };
}

export function instanteCita(valor) {
  if (typeof valor !== 'string' || valor.trim() === '') return null;

  if (tieneZonaHoraria(valor)) {
    const fecha = new Date(aIsoParseable(valor));
    return Number.isNaN(fecha.getTime()) ? null : fecha;
  }

  const coincidencia = REGLAS_FECHA_HORA.exec(valor.trim());
  if (!coincidencia) return null;

  const [, anio, mes, dia, horas, minutos, segundos = '0'] = coincidencia;
  const fecha = `${anio}-${mes}-${dia}`;

  if (!fechaValida(fecha) || Number(horas) > 23 || Number(minutos) > 59 || Number(segundos) > 59) {
    return null;
  }

  // Se interpreta la hora de pared como UTC y se corrige con el offset de CDMX en ese instante (dos pasadas por si cambia el offset).
  const comoUtc = Date.UTC(Number(anio), Number(mes) - 1, Number(dia), Number(horas), Number(minutos), Number(segundos));
  const offsetEn = (ms) => {
    const p = partesEnZona(new Date(ms));
    const pared = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
    return pared - ms;
  };

  let instante = comoUtc - offsetEn(comoUtc);
  instante = comoUtc - offsetEn(instante);

  return new Date(instante);
  return instante;
}

export function formatoFechaCita(fecha) {
  if (typeof fecha !== 'string') return '';

  const coincidencia = REGLAS_FECHA.exec(fecha);
  if (!coincidencia) return '';

  const [, anio, mes, dia] = coincidencia;
  const fechaUtc = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia)));

  if (fechaUtc.getUTCFullYear() !== Number(anio) || fechaUtc.getUTCMonth() !== Number(mes) - 1 || fechaUtc.getUTCDate() !== Number(dia)) {
    return '';
  }

  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(fechaUtc);
}
