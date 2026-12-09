import 'server-only'

// ---------------------------------------------------------------------
// Plantillas de correo (HTML con estilos en línea + versión texto).
// ---------------------------------------------------------------------

const COLOR_AZUL = '#5B9CD8'
const COLOR_AZUL_OSCURO = '#1A2C42'
const COLOR_FONDO = '#EAF2F8'
const COLOR_TEXTO = '#2B3A4A'
const SITIO = 'www.colegiovirtualesencia.cl'

function escaparHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)
}

function escaparAtributo(value: string): string {
  return escaparHtml(value)
}

function formatearClp(valor: number): string {
  return `$${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(valor)}`
}

function formatearFecha(fecha: Date): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Santiago',
  }).format(fecha)
}

/** Dirección pública del logo para los correos (archivo public/correo/logo-esencia.png). */
function urlLogo(): string | null {
  try {
    const base = process.env.APP_BASE_URL
    return base ? new URL('/correo/logo-esencia.png', base).toString() : null
  } catch {
    return null
  }
}

function parrafo(html: string): string {
  return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${COLOR_TEXTO};">${html}</p>`
}

function subtitulo(texto: string): string {
  return `<h2 style="margin:24px 0 10px;font-size:16px;line-height:1.4;color:${COLOR_AZUL_OSCURO};">${escaparHtml(texto)}</h2>`
}

function vinetas(itemsHtml: string[]): string {
  return `<ul style="margin:0 0 14px;padding-left:20px;">${itemsHtml
    .map((item) => `<li style="margin:0 0 10px;font-size:15px;line-height:1.6;color:${COLOR_TEXTO};">${item}</li>`)
    .join('')}</ul>`
}

function tablaDatos(filas: Array<[string, string]>): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse;background:#F6F9FC;border:1px solid #D9E6F2;border-radius:10px;">${filas
    .map(([etiqueta, valor]) => `<tr><td style="padding:9px 14px;font-size:14px;color:#5A6B7D;width:42%;vertical-align:top;border-bottom:1px solid #E6EEF6;">${escaparHtml(etiqueta)}</td><td style="padding:9px 14px;font-size:14px;color:${COLOR_AZUL_OSCURO};font-weight:bold;vertical-align:top;border-bottom:1px solid #E6EEF6;">${escaparHtml(valor)}</td></tr>`)
    .join('')}</table>`
}

function boton(texto: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;"><tr><td style="border-radius:10px;background:${COLOR_AZUL};"><a href="${escaparAtributo(url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${escaparHtml(texto)}</a></td></tr></table>`
}

function plantilla({ preencabezado, titulo, cuerpo }: { preencabezado: string; titulo: string; cuerpo: string }): string {
  const logo = urlLogo()
  const encabezado = logo
    ? `<img src="${escaparAtributo(logo)}" width="180" alt="Colegio Virtual Esencia" style="display:block;margin:0 auto;border:0;max-width:180px;height:auto;">`
    : `<div style="font-size:22px;font-weight:bold;color:${COLOR_AZUL_OSCURO};text-align:center;">Colegio Virtual Esencia</div>`

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escaparHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background:${COLOR_FONDO};font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escaparHtml(preencabezado)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR_FONDO};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="padding:24px 28px 18px;border-bottom:4px solid ${COLOR_AZUL};">${encabezado}</td></tr>
<tr><td style="padding:26px 28px 10px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;color:${COLOR_AZUL_OSCURO};">${escaparHtml(titulo)}</h1>
${cuerpo}
</td></tr>
<tr><td style="padding:18px 28px 24px;background:#F6F9FC;font-size:12px;line-height:1.6;color:#6B7B8C;">
Colegio Virtual Esencia · Colegio Virtual FIDECS SpA · RUT 78.550.688-K<br>
Av. Vicuña Mackenna Poniente N° 6843, oficina 206, La Florida, Región Metropolitana<br>
<a href="https://${SITIO}" style="color:${COLOR_AZUL};">${SITIO}</a>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`
}

// ---------------------------------------------------------------------
// 1) Pago confirmado (al apoderado), con el contrato adjunto.
// ---------------------------------------------------------------------
export function correoPagoConfirmado({
  apoderadoNombre,
  estudianteNombre,
  nivel,
  estudianteEmail,
  pago,
  conContrato,
}: {
  apoderadoNombre: string
  estudianteNombre: string
  nivel: string
  estudianteEmail: string
  pago: { monto: number; flowOrder: string | null; fecha: Date | null } | null
  conContrato: boolean
}) {
  const filasPago: Array<[string, string]> = pago
    ? [
        ['Estudiante', estudianteNombre],
        ['Nivel', nivel],
        ['Monto pagado', formatearClp(pago.monto)],
        ...(pago.flowOrder ? [['N.º de orden Flow', pago.flowOrder] as [string, string]] : []),
        ...(pago.fecha ? [['Fecha', formatearFecha(pago.fecha)] as [string, string]] : []),
      ]
    : [['Estudiante', estudianteNombre], ['Nivel', nivel]]

  const textoContrato = conContrato
    ? 'Adjuntamos el <strong>Contrato de Prestación de Servicios Educativos</strong> (PDF) con los datos de la matrícula. Te pedimos leerlo y guardarlo.'
    : 'En las próximas horas te enviaremos el <strong>Contrato de Prestación de Servicios Educativos</strong> con los datos de la matrícula.'

  const cuerpo = [
    parrafo(`Hola ${escaparHtml(apoderadoNombre)}:`),
    parrafo(`Recibimos el pago de la matrícula de <strong>${escaparHtml(estudianteNombre)}</strong> para <strong>${escaparHtml(nivel)}</strong> (Admisión 2027). Su cupo y su horario quedaron reservados.`),
    tablaDatos(filasPago),
    parrafo(textoContrato),
    subtitulo('Último paso'),
    parrafo('En la página de resultado del pago, indica la cuenta bancaria para eventuales devoluciones y crea la contraseña del estudiante. Si ya cerraste esa página, escríbenos y te ayudamos.'),
    parrafo(`El usuario del estudiante para entrar a la plataforma será su correo: <strong>${escaparHtml(estudianteEmail)}</strong>.`),
    parrafo('Cuando termines, te enviaremos el correo de bienvenida con toda la información para el inicio de clases.'),
  ].join('')

  return {
    subject: `Pago confirmado: matrícula 2027 de ${estudianteNombre} – Colegio Virtual Esencia`,
    html: plantilla({
      preencabezado: `Recibimos el pago de la matrícula de ${estudianteNombre}.`,
      titulo: 'Pago de matrícula confirmado',
      cuerpo,
    }),
    text: [
      `Hola ${apoderadoNombre}:`,
      '',
      `Recibimos el pago de la matrícula de ${estudianteNombre} para ${nivel} (Admisión 2027). Su cupo y su horario quedaron reservados.`,
      '',
      ...filasPago.map(([etiqueta, valor]) => `${etiqueta}: ${valor}`),
      '',
      conContrato
        ? 'Adjuntamos el Contrato de Prestación de Servicios Educativos (PDF) con los datos de la matrícula. Te pedimos leerlo y guardarlo.'
        : 'En las próximas horas te enviaremos el Contrato de Prestación de Servicios Educativos con los datos de la matrícula.',
      '',
      'Último paso: en la página de resultado del pago, indica la cuenta bancaria para eventuales devoluciones y crea la contraseña del estudiante. Si ya cerraste esa página, escríbenos y te ayudamos.',
      `El usuario del estudiante será su correo: ${estudianteEmail}.`,
      '',
      `Colegio Virtual Esencia · ${SITIO}`,
    ].join('\n'),
  }
}

// ---------------------------------------------------------------------
// 2) Bienvenida oficial (al apoderado), al crear la contraseña.
//    Textos de "Mensajes de bienvenida": versión 1.° a 4.° Básico y
//    versión 5.° Básico a IV Medio. Incluye horario, acceso y la
//    confirmación de los datos para devoluciones.
// ---------------------------------------------------------------------
export interface DatosRetractoCorreo {
  banco: string
  tipoCuenta: string
  numeroCuenta: string
  titularNombre: string
  titularRut: string
  correo: string
}

const TIPOS_CUENTA: Record<string, string> = {
  corriente: 'Cuenta corriente',
  vista: 'Cuenta vista / CuentaRUT',
  ahorro: 'Cuenta de ahorro',
}

function formatearRut(rut: string): string {
  const coincidencia = /^(\d{1,9})-([\dkK])$/.exec(rut.trim())
  if (!coincidencia) return rut
  return `${coincidencia[1].replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${coincidencia[2].toUpperCase()}`
}

/** 1.º a 4.º Básico usan la versión para los más pequeños. */
export function esPrimerCiclo(nivel: string): boolean {
  return /^[1-4]\s*\.?\s*[º°o]?\s*b[áa]sico/i.test(nivel.trim())
}

export function correoBienvenida({
  apoderadoNombre,
  estudianteNombre,
  nivel,
  estudianteEmail,
  arancel,
  clases,
  retracto,
  correoContacto,
  urlLogin,
  descuentoHermanoPorcentaje,
}: {
  apoderadoNombre: string
  estudianteNombre: string
  nivel: string
  estudianteEmail: string
  arancel: number | null
  clases: Array<{ asignatura: string; horario: string | null }>
  retracto: DatosRetractoCorreo | null
  correoContacto: string
  urlLogin: string
  descuentoHermanoPorcentaje?: number | null
}) {
  const ap = escaparHtml(apoderadoNombre)
  const est = escaparHtml(estudianteNombre)
  const niv = escaparHtml(nivel)
  const primerCiclo = esPrimerCiclo(nivel)
  const montoArancel = arancel !== null ? formatearClp(arancel) : null
  const detalleDescuento = descuentoHermanoPorcentaje !== null && descuentoHermanoPorcentaje !== undefined
    ? ` (con ${descuentoHermanoPorcentaje}% de descuento por hermano)`
    : ''

  const introHtml = primerCiclo
    ? [
        parrafo(`Estimado/a ${ap}:`),
        parrafo(`¡Es una alegría darte la bienvenida oficial a Colegio Virtual Esencia! Confirmamos que la matrícula de <strong>${est}</strong> para <strong>${niv}</strong> del proceso Admisión 2027, junto con la selección de su bloque horario de mañana, se ha completado con éxito.`),
        parrafo('Gracias por confiar en nuestra propuesta educativa, inspirada en el legado de la profesora normalista y fonoaudióloga Lila Castro, donde acompañamos a los más pequeños con calidez, estructura y respeto por su propio ritmo de aprendizaje.'),
      ]
    : [
        parrafo(`Estimado/a ${ap}:`),
        parrafo(`¡Te damos la bienvenida oficial a Colegio Virtual Esencia! Confirmamos la matrícula de <strong>${est}</strong> para <strong>${niv}</strong> (Admisión 2027) y la selección de sus bloques horarios.`),
        parrafo('Nuestra propuesta combina flexibilidad y estructura, inspirada en el legado de la profesora normalista y fonoaudióloga Lila Castro, para potenciar la autonomía y el pensamiento crítico.'),
      ]

  const itemsHtml = primerCiclo
    ? [
        '<strong>Inicio de clases y acceso a plataforma (1 de marzo):</strong> Tu cupo y bloque horario (sujeto a quórum mínimo) ya están asegurados. El inicio oficial de clases es el 1 de marzo; en esa fecha se habilitará el acceso a nuestra plataforma 24/7.',
        '<strong>Acompañamiento y nivelación:</strong> Partiremos en marzo con un programa de nivelación. Durante todo el año contarán con grupos reducidos (máx. 15 alumnos), clases de 45 minutos bajo criterios de neuroeducación, hora diaria de consultas, apoyo de psicopedagoga y educadora diferencial, y guía para los Exámenes Libres MINEDUC.',
        `<strong>Pago de arancel:</strong> Si matriculaste en diciembre, el arancel${montoArancel ? ` de ${montoArancel}${detalleDescuento}` : ''} se gestiona a partir de enero al contado o en cuotas con tarjeta bancaria en nuestra web.`,
      ]
    : [
        '<strong>Malla y aula virtual:</strong> Horarios asegurados y acceso próximo a la plataforma integrada con ruta de estudio, material interactivo y clases grabadas.',
        '<strong>Formación y talleres:</strong> Asignaturas del currículum MINEDUC, preparación para Exámenes Libres, talleres formativos (tecnología, IA, oratoria, finanzas, filosofía, etc.) y reforzamiento PAES para III y IV Medio.',
        '<strong>Acompañamiento y nivelación:</strong> Clases en vivo de 45 minutos (máx. 15 alumnos), consultas diarias en línea con profesores, informes de avance, apoyo psicopedagógico y nivelación inicial.',
        `<strong>Arancel:</strong> Si reservaste en diciembre, el arancel${montoArancel ? ` de ${montoArancel}${detalleDescuento}` : ''} se puede pagar desde el 16 de enero al contado o en cuotas con tarjeta en la plataforma.`,
      ]

  const filasHorario: Array<[string, string]> = clases.map((clase) => [clase.asignatura, clase.horario ?? 'Por confirmar'])

  const filasRetracto: Array<[string, string]> | null = retracto
    ? [
        ['Banco', retracto.banco],
        ['Tipo de cuenta', TIPOS_CUENTA[retracto.tipoCuenta] ?? retracto.tipoCuenta],
        ['N.º de cuenta', retracto.numeroCuenta],
        ['Titular', retracto.titularNombre],
        ['RUT del titular', formatearRut(retracto.titularRut)],
        ['Correo', retracto.correo],
      ]
    : null

  const cuerpo = [
    ...introHtml,
    subtitulo('¿Qué viene ahora?'),
    vinetas(itemsHtml),
    ...(filasHorario.length > 0 ? [subtitulo(`Horario de ${estudianteNombre}`), tablaDatos(filasHorario)] : []),
    subtitulo('Acceso a la plataforma'),
    parrafo(`Usuario: <strong>${escaparHtml(estudianteEmail)}</strong>. La contraseña es la que crearon al terminar la matrícula.`),
    boton('Iniciar sesión', urlLogin),
    ...(filasRetracto
      ? [
          subtitulo('Datos para devoluciones'),
          parrafo('Registramos estos datos para una eventual devolución (derecho a retracto o si el año académico no se abre por falta de quórum):'),
          tablaDatos(filasRetracto),
          parrafo(`Si algún dato no es correcto, escríbenos a <a href="mailto:${escaparAtributo(correoContacto)}" style="color:${COLOR_AZUL};">${escaparHtml(correoContacto)}</a>.`),
        ]
      : []),
    parrafo(`Ante cualquier duda, escríbenos a través de <a href="https://${SITIO}" style="color:${COLOR_AZUL};">${SITIO}</a> o responde a este correo.`),
    parrafo('Un afectuoso saludo,<br><strong>Equipo Directivo y de Admisión — Colegio Virtual Esencia</strong>'),
  ].join('')

  const quitarEtiquetas = (html: string) => html.replace(/<[^>]+>/g, '')
  const text = [
    `Estimado/a ${apoderadoNombre}:`,
    '',
    ...(primerCiclo
      ? [
          `¡Es una alegría darte la bienvenida oficial a Colegio Virtual Esencia! Confirmamos que la matrícula de ${estudianteNombre} para ${nivel} del proceso Admisión 2027, junto con la selección de su bloque horario de mañana, se ha completado con éxito.`,
          '',
          'Gracias por confiar en nuestra propuesta educativa, inspirada en el legado de la profesora normalista y fonoaudióloga Lila Castro, donde acompañamos a los más pequeños con calidez, estructura y respeto por su propio ritmo de aprendizaje.',
        ]
      : [
          `¡Te damos la bienvenida oficial a Colegio Virtual Esencia! Confirmamos la matrícula de ${estudianteNombre} para ${nivel} (Admisión 2027) y la selección de sus bloques horarios.`,
          '',
          'Nuestra propuesta combina flexibilidad y estructura, inspirada en el legado de la profesora normalista y fonoaudióloga Lila Castro, para potenciar la autonomía y el pensamiento crítico.',
        ]),
    '',
    '¿Qué viene ahora?',
    ...itemsHtml.map((item) => `• ${quitarEtiquetas(item)}`),
    ...(filasHorario.length > 0
      ? ['', `Horario de ${estudianteNombre}:`, ...filasHorario.map(([a, h]) => `- ${a}: ${h}`)]
      : []),
    '',
    `Acceso a la plataforma: usuario ${estudianteEmail}. Iniciar sesión: ${urlLogin}`,
    ...(filasRetracto
      ? [
          '',
          'Datos para devoluciones (retracto o falta de quórum):',
          ...filasRetracto.map(([etiqueta, valor]) => `- ${etiqueta}: ${valor}`),
          `Si algún dato no es correcto, escríbenos a ${correoContacto}.`,
        ]
      : []),
    '',
    `Ante cualquier duda, escríbenos a través de ${SITIO} o responde a este correo.`,
    '',
    'Un afectuoso saludo,',
    'Equipo Directivo y de Admisión — Colegio Virtual Esencia',
  ].join('\n')

  return {
    subject: '¡Bienvenido/a al Colegio Virtual Esencia! Confirmación de matrícula y horario 2027 ✨',
    html: plantilla({
      preencabezado: `Matrícula de ${estudianteNombre} confirmada para ${nivel}.`,
      titulo: '¡Bienvenidos a Colegio Virtual Esencia!',
      cuerpo,
    }),
    text,
  }
}

// ---------------------------------------------------------------------
// 3) Aviso al estudiante: contraseña creada.
// ---------------------------------------------------------------------
export function correoContrasenaCreada({
  estudianteNombre,
  estudianteEmail,
  urlLogin,
}: {
  estudianteNombre: string
  estudianteEmail: string
  urlLogin: string
}) {
  const cuerpo = [
    parrafo(`Hola ${escaparHtml(estudianteNombre)}:`),
    parrafo('Tu contraseña fue creada correctamente. 👋✨ Te damos la más cordial bienvenida a Colegio Virtual Esencia.'),
    parrafo(`Tu usuario es: <strong>${escaparHtml(estudianteEmail)}</strong>.`),
    boton('Iniciar sesión', urlLogin),
    parrafo('Si no fuiste tú, avisa al colegio.'),
  ].join('')

  return {
    subject: 'Tu contraseña fue creada – Colegio Virtual Esencia',
    html: plantilla({
      preencabezado: 'Tu cuenta de Colegio Virtual Esencia está lista.',
      titulo: 'Tu cuenta está lista',
      cuerpo,
    }),
    text: [
      `Hola ${estudianteNombre},`,
      '',
      'Tu contraseña fue creada correctamente. Te damos la más cordial bienvenida a Colegio Virtual Esencia.',
      `Tu usuario es: ${estudianteEmail}.`,
      '',
      `Iniciar sesión: ${urlLogin}`,
      '',
      'Si no fuiste tú, avisa al colegio.',
    ].join('\n'),
  }
}
