import 'server-only'
import { crearPdf, type Bloque, type Tramo } from '@/lib/server/pdf-simple'
import { LOGO_CONTRATO } from '@/lib/server/logo-contrato'
import { CORREO_ADMINISTRACION, VALORES_2027, formatoClp } from '@/config/legal'

// ---------------------------------------------------------------------
// Contrato de Prestación de Servicios Educativos Virtuales, rellenado con
// los datos de la matrícula. Se adjunta en el correo de pago confirmado.
// Los textos fijos están aquí abajo: si Administración cambia el
// contrato, se editan en este archivo.
// ---------------------------------------------------------------------

export interface DatosContrato {
  /** N.º de inscripción: número de orden de Flow (o folio de la reserva). */
  folio: string
  /** Fecha en que se confirmó el pago. */
  fechaPago: Date
  /** 'reserva' = solo matrícula (Modalidad A); 'pago_total' = matrícula + arancel (Modalidad B). */
  modalidad: 'reserva' | 'pago_total'
  apoderado: {
    nombre: string
    tipoDocumento: string
    numeroDocumento: string
    email: string
    telefono: string
  }
  estudianteNombre: string
  nivel: string
  /** Monto efectivamente pagado en este acto. */
  montoPagado: number
  /** Valores del nivel (tabla aranceles_nivel). */
  matriculaNivel: number | null
  arancelNivel: number | null
  descuentoHermano: { porcentaje: number; arancelLista: number } | null
}

const AZUL_OSCURO: [number, number, number] = [0.1, 0.17, 0.26]

export function formatearClp(valor: number): string {
  return `$${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(valor)}`
}

export function formatearFechaLarga(fecha: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Santiago',
  }).format(fecha)
}

/** "12345678-5" → "12.345.678-5". Otros formatos quedan igual. */
export function formatearRut(rut: string): string {
  const coincidencia = /^(\d{1,9})-([\dkK])$/.exec(rut.trim())
  if (!coincidencia) return rut
  const cuerpo = coincidencia[1].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${cuerpo}-${coincidencia[2].toUpperCase()}`
}

export function documentoLegible(tipo: string, numero: string): { etiqueta: string; valor: string } {
  if (tipo === 'RUN') return { etiqueta: 'RUT', valor: formatearRut(numero) }
  if (tipo === 'PASAPORTE') return { etiqueta: 'Pasaporte', valor: numero }
  return { etiqueta: tipo, valor: numero }
}

export function nombreArchivoContrato(datos: Pick<DatosContrato, 'folio'>): string {
  return `Contrato-Colegio-Virtual-Esencia-2027-${datos.folio.replace(/[^0-9A-Za-z-]/g, '')}.pdf`
}

const n = (texto: string): Tramo => ({ texto })
const b = (texto: string): Tramo => ({ texto, fuente: 'negrita' })

function clausula(titulo: string, cuerpo: Tramo[]): Bloque {
  return { tipo: 'parrafo', tramos: [b(`${titulo} `), ...cuerpo], alineacion: 'justificado', espacioDespues: 8 }
}

const P = VALORES_2027.primerCiclo
const S = VALORES_2027.segundoCiclo

function clausulaTercera(d: DatosContrato): Bloque[] {
  const matricula = formatearClp(d.montoPagado)
  const respaldo = `respaldada mediante el comprobante de pago N.º de orden Flow ${d.folio}`

  if (d.modalidad === 'pago_total') {
    const montoMatricula = d.matriculaNivel ?? 0
    const montoArancel = d.arancelNivel ?? Math.max(d.montoPagado - montoMatricula, 0)
    return [
      clausula('TERCERO: Valor y Pago Total Anticipado.', [
        n('Por la prestación integral de los servicios educativos anuales descritos en la cláusula primera, el Contratante ha pagado en este acto la suma total de '),
        b(formatearClp(d.montoPagado)),
        n(' (correspondiente a '),
        b(formatearClp(montoMatricula)),
        n(' por concepto de Matrícula Anual y '),
        b(formatearClp(montoArancel)),
        ...(d.descuentoHermano
          ? [n(` (valor de lista ${formatearClp(d.descuentoHermano.arancelLista)}, con ${d.descuentoHermano.porcentaje}% de descuento por hermano matriculado)`)]
          : []),
        n(` por concepto de Arancel Anual 2027, según valores vigentes: ${formatoClp(P.matricula)} matrícula + ${formatoClp(P.arancel)} arancel para ${P.niveles}; ${formatoClp(S.matricula)} matrícula + ${formatoClp(S.arancel)} arancel para ${S.niveles}), ${respaldo}, declarando La Plataforma haber recibido el pago íntegro del año académico 2027, sin existir cuotas ni saldos pendientes posteriores.`),
      ]),
    ]
  }

  return [
    clausula('TERCERO: Valor y Modalidad de Pago en Dos Hitos.', [
      n(`El valor total del programa anual se divide en dos pagos únicos e independientes según el nivel educacional contratado (${P.niveles}: Matrícula ${formatoClp(P.matricula)} y Arancel Anual ${formatoClp(P.arancel)}; ${S.niveles}: Matrícula ${formatoClp(S.matricula)} y Arancel Anual ${formatoClp(S.arancel)}):`),
    ]),
    {
      tipo: 'parrafo',
      sangria: 18,
      alineacion: 'justificado',
      espacioDespues: 6,
      tramos: [
        b('1. Matrícula Anual (pagada en este acto): '),
        n('El Contratante ha abonado la suma de '),
        b(matricula),
        n(`, ${respaldo}, quedando reservado su cupo para el año académico 2027.`),
      ],
    },
    {
      tipo: 'parrafo',
      sangria: 18,
      alineacion: 'justificado',
      espacioDespues: 8,
      tramos: [
        b('2. Arancel Anual 2027: '),
        n('Ascendente a la suma única de '),
        b(d.arancelNivel !== null ? formatearClp(d.arancelNivel) : 'el valor vigente para el nivel'),
        ...(d.descuentoHermano
          ? [n(` (valor de lista ${formatearClp(d.descuentoHermano.arancelLista)}, con ${d.descuentoHermano.porcentaje}% de descuento por hermano matriculado)`)]
          : []),
        n(', el cual deberá ser pagado íntegramente entre el 16 y el 31 de enero de 2027 al contado o mediante tarjeta de crédito/débito en la plataforma de pago. Se deja expresa constancia de que La Plataforma no otorga crédito directo ni cobra mensualidades durante el año; cualquier pago en cuotas se gestionará exclusivamente mediante la tarjeta de crédito del Contratante con su entidad bancaria. La falta de pago del arancel anual dentro del plazo indicado facultará a La Plataforma para liberar el cupo sin derecho a restitución de la matrícula.'),
      ],
    },
  ]
}

/** Arma el contrato y devuelve el PDF. */
export function generarContratoPdf(d: DatosContrato): Uint8Array {
  const documento = documentoLegible(d.apoderado.tipoDocumento, d.apoderado.numeroDocumento)
  const fecha = formatearFechaLarga(d.fechaPago)
  const subtitulo = d.modalidad === 'pago_total'
    ? '(MODALIDAD PAGO TOTAL ANTICIPADO)'
    : '(MODALIDAD RESERVA DE MATRÍCULA)'

  const bloques: Bloque[] = [
    {
      tipo: 'imagen',
      jpeg: Buffer.from(LOGO_CONTRATO.base64, 'base64'),
      anchoPx: LOGO_CONTRATO.anchoPx,
      altoPx: LOGO_CONTRATO.altoPx,
      ancho: 150,
      alineacion: 'centro',
      espacioDespues: 10,
    },
    {
      tipo: 'parrafo',
      tramos: [b('CONTRATO DE PRESTACIÓN DE SERVICIOS EDUCATIVOS VIRTUALES')],
      tamano: 13,
      alineacion: 'centro',
      color: AZUL_OSCURO,
      espacioDespues: 0,
    },
    {
      tipo: 'parrafo',
      tramos: [b(subtitulo)],
      tamano: 10.5,
      alineacion: 'centro',
      color: AZUL_OSCURO,
      espacioDespues: 12,
    },
    { tipo: 'parrafo', tramos: [b('N.º DE INSCRIPCIÓN: '), n(d.folio)], espacioDespues: 0 },
    { tipo: 'parrafo', tramos: [b('FECHA DE EMISIÓN: '), n(fecha)], espacioDespues: 4 },
    { tipo: 'linea', espacioAntes: 4, espacioDespues: 6 },
    {
      tipo: 'parrafo',
      alineacion: 'justificado',
      espacioDespues: 6,
      tramos: [
        n('Entre '),
        b('Colegio Virtual FIDECS SpA'),
        n(', RUT 78.550.688-K, nombre de fantasía "Esencia SpA", representada legalmente por doña María Isabel Sáez Vila, C.I. 15.635.834-7, con domicilio comercial en Av. Vicuña Mackenna Poniente N° 6843, oficina 206, comuna de La Florida, Región Metropolitana, en adelante "La Plataforma", por una parte; y por la otra, el/la contratante/apoderado(a) individualizado(a) en el registro de compra:'),
      ],
    },
    {
      tipo: 'lista',
      espacioDespues: 6,
      items: [
        [b('Nombre Apoderado/Contratante: '), n(d.apoderado.nombre)],
        [b(`${documento.etiqueta}: `), n(documento.valor)],
        [b('Correo electrónico: '), n(d.apoderado.email)],
        [b('Teléfono: '), n(d.apoderado.telefono)],
        [b('Alumno(a) Beneficiario(a): '), n(d.estudianteNombre), n(' — '), b('Nivel/Curso: '), n(d.nivel)],
      ],
    },
    { tipo: 'parrafo', tramos: [n('Se acuerda el siguiente Contrato de Prestación de Servicios Educativos:')], espacioDespues: 8 },
    clausula('PRIMERO: Objeto del Contrato.', [
      n('La Plataforma se obliga a prestar al Alumno(a) individualizado(a) servicios de preparación académica virtual para exámenes libres correspondientes al nivel '),
      b(d.nivel),
      n(', durante el año académico 2027 (marzo a noviembre de 2027), a través de su aula virtual. El programa incluye acceso a clases sincrónicas, material descargable y talleres de reforzamiento conforme al plan contratado.'),
    ]),
    clausula('SEGUNDO: Alcance Académico.', [
      n('El Contratante declara conocer y aceptar que La Plataforma imparte preparación académica complementaria, siendo de exclusiva responsabilidad del Apoderado/Alumno realizar la inscripción oficial para rendir los exámenes libres en las fechas y sedes que determine el Ministerio de Educación (MINEDUC).'),
    ]),
    ...clausulaTercera(d),
    clausula('CUARTO: Condición Suspensiva de Apertura y Garantía de Reembolso Total.', [
      n('La apertura definitiva del año académico 2027 queda condicionada a alcanzar el quórum mínimo de alumnos inscritos al 15 de enero de 2027. Si dicha meta no se cumple, este contrato quedará sin efecto de pleno derecho y Esencia SpA restituirá al Contratante el '),
      b(d.modalidad === 'pago_total' ? '100% de los montos pagados' : '100% de la matrícula pagada'),
      n(' mediante transferencia bancaria a la cuenta que el Contratante informó en el sitio web después del pago, a más tardar el 25 de enero de 2027.'),
    ]),
    clausula('QUINTO: Retracto Legal y Política de No Devolución Posterior.', [
      n(`De conformidad con el artículo 3° bis de la Ley N° 19.496, el Contratante dispone de 10 días corridos desde la fecha de este contrato para retractarse y solicitar la devolución íntegra de su matrícula escribiendo a ${CORREO_ADMINISTRACION}, siempre que no haya iniciado clases ni accedido a contenidos digitales. `),
      b('Política de pago único anual: '),
      n('Una vez confirmada la apertura del año académico después del 15 de enero de 2027 y pagado el Arancel Anual 2027, no procederán devoluciones parciales ni totales por retiro voluntario del estudiante durante el año, atendida la naturaleza de pago anual anticipado y reserva exclusiva de cupo docente.'),
    ]),
    clausula('SEXTO: Propiedad Intelectual y Normas de Convivencia Virtual.', [
      n('El acceso al aula virtual es personal e intransferible. Queda estrictamente prohibida la reproducción, grabación no autorizada, difusión o comercialización de las clases en vivo, guías y materiales protegidos por derechos de autor de Esencia SpA.'),
    ]),
    clausula('SÉPTIMO: Aceptación Electrónica.', [
      n('De conformidad con la Ley N° 19.799 sobre Documentos Electrónicos y Firma Electrónica, las partes aceptan expresamente que el pago realizado en el sitio web, la aceptación de los Términos y Condiciones y la recepción de este documento en el correo electrónico registrado constituyen plena manifestación de voluntad y consentimiento válido para todos los efectos legales.'),
    ]),
    { tipo: 'espacio', alto: 10 },
    { tipo: 'parrafo', tramos: [n('Atentamente,')], espacioDespues: 14, mantenerConSiguiente: true },
    { tipo: 'parrafo', tramos: [b('Administración Esencia Colegio Virtual')], espacioDespues: 0, mantenerConSiguiente: true },
    { tipo: 'parrafo', tramos: [n('Colegio Virtual FIDECS SpA — RUT 78.550.688-K')], espacioDespues: 0 },
  ]

  return crearPdf(bloques, {
    titulo: `Contrato de Prestación de Servicios Educativos Virtuales — ${d.estudianteNombre}`,
    autor: 'Colegio Virtual FIDECS SpA (Esencia)',
    pie: `Colegio Virtual FIDECS SpA · RUT 78.550.688-K · Contrato N.º ${d.folio}`,
    fecha: d.fechaPago,
  })
}
