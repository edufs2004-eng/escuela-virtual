import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

async function importarModuloServidor(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const sourceWithoutServerGuard = source.replace(/^import ['"]server-only['"]\r?\n/m, '')
  const javascript = ts.transpile(sourceWithoutServerGuard, {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  })
  const dataUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`
  return import(dataUrl)
}

const [{ enviarCorreo }, { correoPagoConfirmado, correoBienvenida, correoContrasenaCreada, esPrimerCiclo }] =
  await Promise.all([
    importarModuloServidor('./correo.ts'),
    importarModuloServidor('./plantillas-correo.ts'),
  ])

const mailOptions = {
  to: 'student@example.test',
  subject: 'Test',
  html: '<p>Test</p>',
  text: 'Test',
}

function saveMailEnvironment() {
  const previous = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  }
  process.env.RESEND_API_KEY = 'test-api-key'
  process.env.EMAIL_FROM = 'test@example.test'
  return () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

test('retries one network failure', async () => {
  const restoreEnvironment = saveMailEnvironment()
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    if (attempts === 1) throw new TypeError('network unavailable')
    return new Response(null, { status: 202 })
  }

  try {
    await enviarCorreo(mailOptions)
    assert.equal(attempts, 2)
  } finally {
    globalThis.fetch = originalFetch
    restoreEnvironment()
  }
})

test('sends attachments as base64 and the optional reply-to address', async () => {
  const restoreEnvironment = saveMailEnvironment()
  const previousReplyTo = process.env.EMAIL_REPLY_TO
  process.env.EMAIL_REPLY_TO = 'administracion@example.test'
  const originalFetch = globalThis.fetch
  let body = null
  globalThis.fetch = async (_url, init) => {
    body = JSON.parse(init.body)
    return new Response(null, { status: 200 })
  }

  try {
    await enviarCorreo({
      ...mailOptions,
      attachments: [{ filename: 'contrato.pdf', content: new Uint8Array([0x25, 0x50, 0x44, 0x46]) }],
    })
    assert.equal(body.reply_to, 'administracion@example.test')
    assert.deepEqual(body.attachments, [{ filename: 'contrato.pdf', content: 'JVBERg==' }])
  } finally {
    globalThis.fetch = originalFetch
    if (previousReplyTo === undefined) delete process.env.EMAIL_REPLY_TO
    else process.env.EMAIL_REPLY_TO = previousReplyTo
    restoreEnvironment()
  }
})

test('retries once for a 5xx response', async () => {
  const restoreEnvironment = saveMailEnvironment()
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    if (attempts === 1) {
      return new Response(JSON.stringify({ name: 'api_error', message: 'Temporary failure' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response(null, { status: 202 })
  }

  try {
    await enviarCorreo(mailOptions)
    assert.equal(attempts, 2)
  } finally {
    globalThis.fetch = originalFetch
    restoreEnvironment()
  }
})

test('includes a bounded Resend error message for non-retryable responses', async () => {
  const restoreEnvironment = saveMailEnvironment()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    name: 'validation_error',
    message: 'x'.repeat(500),
  }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })

  try {
    await assert.rejects(enviarCorreo(mailOptions), (error) => {
      assert.equal(error.message.length, 300)
      assert.match(error.message, /^Resend 400 validation_error:/)
      return true
    })
  } finally {
    globalThis.fetch = originalFetch
    restoreEnvironment()
  }
})

test('escapes names in the payment confirmation email and mentions the contract', () => {
  const email = correoPagoConfirmado({
    apoderadoNombre: '<b>Apoderado</b>',
    estudianteNombre: '<script>Estudiante</script>',
    nivel: '1.º Medio',
    estudianteEmail: 'alumno@example.test',
    pago: { monto: 95000, flowOrder: '12049379', fecha: new Date('2026-12-01T14:30:00Z') },
    conContrato: true,
  })

  assert.match(email.subject, /^Pago confirmado: matrícula 2027 de /)
  assert.match(email.html, /&lt;b&gt;Apoderado&lt;\/b&gt;/)
  assert.match(email.html, /&lt;script&gt;Estudiante&lt;\/script&gt;/)
  assert.doesNotMatch(email.html, /<script>/)
  assert.match(email.html, /\$95\.000/)
  assert.match(email.html, /Contrato de Prestación de Servicios Educativos/)
  assert.match(email.text, /<b>Apoderado<\/b>/)
})

test('welcome email picks the version by level and confirms the refund data', () => {
  const base = {
    apoderadoNombre: 'Ana',
    estudianteNombre: '<i>Tomás</i>',
    estudianteEmail: 'alumno@example.test',
    arancel: 600000,
    clases: [{ asignatura: 'Matemáticas', horario: 'Lunes 09:00 - 09:45' }],
    retracto: {
      banco: 'BancoEstado', tipoCuenta: 'vista', numeroCuenta: '12345678',
      titularNombre: 'Ana Pérez', titularRut: '11111111-1', correo: 'ana@example.test',
    },
    correoContacto: 'administracion@example.test',
    urlLogin: 'https://escuela.example/login?a=1&b=2',
  }
  const basica = correoBienvenida({ ...base, nivel: '2.º Básico' })
  assert.match(basica.html, /bloque horario de mañana/)
  assert.match(basica.html, /\$600\.000/)
  assert.match(basica.html, /11\.111\.111-1/)
  assert.match(basica.html, /Cuenta vista/)
  assert.match(basica.html, /&lt;i&gt;Tomás&lt;\/i&gt;/)
  assert.match(basica.html, /href="https:\/\/escuela\.example\/login\?a=1&amp;b=2"/)

  const media = correoBienvenida({ ...base, nivel: '1.º Medio', arancel: 750000 })
  assert.match(media.html, /reforzamiento PAES/)
  assert.match(media.html, /\$750\.000/)
  assert.equal(esPrimerCiclo('4.º Básico'), true)
  assert.equal(esPrimerCiclo('5.º Básico'), false)
  assert.equal(esPrimerCiclo('1.º Medio'), false)
})

test('welcome email includes sibling discount in HTML and text only when supplied', () => {
  const base = {
    apoderadoNombre: 'Ana',
    estudianteNombre: 'Tomás',
    nivel: '2.º Básico',
    estudianteEmail: 'alumno@example.test',
    arancel: 600000,
    clases: [],
    retracto: null,
    correoContacto: 'administracion@example.test',
    urlLogin: 'https://escuela.example/login',
  }

  const conDescuento = correoBienvenida({ ...base, descuentoHermanoPorcentaje: 20 })
  assert.match(conDescuento.html, /\(con 20% de descuento por hermano\)/)
  assert.match(conDescuento.text, /\(con 20% de descuento por hermano\)/)

  const sinDescuento = correoBienvenida(base)
  assert.match(sinDescuento.text, /el arancel de \$600\.000 se gestiona/)
  assert.doesNotMatch(sinDescuento.html, /descuento por hermano/)
  assert.doesNotMatch(sinDescuento.text, /descuento por hermano/)
})

test('escapes the student name and includes the login details', () => {
  const email = correoContrasenaCreada({
    estudianteNombre: '<em>Estudiante</em>',
    estudianteEmail: 'alumno@example.test',
    urlLogin: 'https://escuela.example/login',
  })

  assert.equal(email.subject, 'Tu contraseña fue creada – Colegio Virtual Esencia')
  assert.match(email.html, /&lt;em&gt;Estudiante&lt;\/em&gt;/)
  assert.match(email.html, /alumno@example\.test/)
  assert.match(email.html, /Si no fuiste tú, avisa al colegio\./)
  assert.match(email.text, /https:\/\/escuela\.example\/login/)
})
