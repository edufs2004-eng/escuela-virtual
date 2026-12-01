import 'server-only'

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

export function correoBienvenidaApoderado({
  apoderadoNombre,
  estudianteNombre,
  nivel,
  estudianteEmail,
  urlLogin,
}: {
  apoderadoNombre: string
  estudianteNombre: string
  nivel: string
  estudianteEmail: string
  urlLogin: string
}) {
  const safeApoderado = escaparHtml(apoderadoNombre)
  const safeEstudiante = escaparHtml(estudianteNombre)
  const safeNivel = escaparHtml(nivel)
  const safeEmail = escaparHtml(estudianteEmail)
  const safeUrlLogin = escaparAtributo(urlLogin)

  return {
    subject: 'Matrícula confirmada – Colegio Virtual Esencia',
    html: [
      `<p>Hola ${safeApoderado},</p>`,
      `<p>La matrícula de ${safeEstudiante} en ${safeNivel} está confirmada.</p>`,
      `<p>¡Te damos la bienvenida a Colegio Virtual Esencia!</p>`,
      `<p>El usuario para iniciar sesión es el correo del estudiante: <strong>${safeEmail}</strong>.</p>`,
      '<p>La contraseña se crea en la página de resultado después del pago.</p>',
      `<p><a href="${safeUrlLogin}">Iniciar sesión</a></p>`,
    ].join(''),
    text: [
      `Hola ${apoderadoNombre},`,
      '',
      `La matrícula de ${estudianteNombre} en ${nivel} está confirmada.`,
      '¡Te damos la bienvenida a Colegio Virtual Esencia!',
      '',
      `El usuario para iniciar sesión es el correo del estudiante: ${estudianteEmail}.`,
      'La contraseña se crea en la página de resultado después del pago.',
      '',
      `Iniciar sesión: ${urlLogin}`,
    ].join('\n'),
  }
}

export function correoContrasenaCreada({
  estudianteNombre,
  estudianteEmail,
  urlLogin,
}: {
  estudianteNombre: string
  estudianteEmail: string
  urlLogin: string
}) {
  const safeEstudiante = escaparHtml(estudianteNombre)
  const safeEmail = escaparHtml(estudianteEmail)
  const safeUrlLogin = escaparAtributo(urlLogin)

  return {
    subject: 'Tu contraseña fue creada – Colegio Virtual Esencia',
    html: [
      `<p>Hola ${safeEstudiante},</p>`,
      '<p>Tu contraseña fue creada correctamente.</p>',
      `<p>Tu usuario es: <strong>${safeEmail}</strong>.</p>`,
      `<p><a href="${safeUrlLogin}">Iniciar sesión</a></p>`,
      '<p>Si no fuiste tú, avisa al colegio.</p>',
    ].join(''),
    text: [
      `Hola ${estudianteNombre},`,
      '',
      'Tu contraseña fue creada correctamente.',
      `Tu usuario es: ${estudianteEmail}.`,
      '',
      `Iniciar sesión: ${urlLogin}`,
      '',
      'Si no fuiste tú, avisa al colegio.',
    ].join('\n'),
  }
}
