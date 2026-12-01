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

const [{ enviarCorreo }, { correoBienvenidaApoderado, correoContrasenaCreada }] =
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

test('escapes names and login URL in the guardian welcome email', () => {
  const email = correoBienvenidaApoderado({
    apoderadoNombre: '<b>Apoderado</b>',
    estudianteNombre: '<script>Estudiante</script>',
    nivel: '1.º Medio',
    estudianteEmail: 'alumno@example.test',
    urlLogin: 'https://escuela.example/login?a=1&b=2',
  })

  assert.equal(email.subject, 'Matrícula confirmada – Colegio Virtual Esencia')
  assert.match(email.html, /&lt;b&gt;Apoderado&lt;\/b&gt;/)
  assert.match(email.html, /&lt;script&gt;Estudiante&lt;\/script&gt;/)
  assert.match(email.html, /href="https:\/\/escuela\.example\/login\?a=1&amp;b=2"/)
  assert.match(email.text, /<b>Apoderado<\/b>/)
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
