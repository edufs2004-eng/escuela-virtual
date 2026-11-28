import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  crearSesionPruebas,
  validarCredencialesPruebas,
  validarSesionPruebas,
} from './matricula-pruebas.ts'

test('el acceso de prueba exige credenciales y una sesión firmada vigente', () => {
  const names = [
    'VERCEL_ENV',
    'MATRICULA_PRUEBAS_ENABLED',
    'MATRICULA_PRUEBAS_EMAIL',
    'MATRICULA_PRUEBAS_PASSWORD',
    'MATRICULA_PRUEBAS_SESSION_SECRET',
    'MATRICULA_PRUEBAS_MONTO_CLP',
  ]
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  Object.assign(process.env, {
    VERCEL_ENV: 'preview',
    MATRICULA_PRUEBAS_ENABLED: 'true',
    MATRICULA_PRUEBAS_EMAIL: 'tester@example.invalid',
    MATRICULA_PRUEBAS_PASSWORD: 'test-password-fixed',
    MATRICULA_PRUEBAS_SESSION_SECRET: 'test-session-secret-with-at-least-32-bytes',
    MATRICULA_PRUEBAS_MONTO_CLP: '95000',
  })

  try {
    assert.equal(validarCredencialesPruebas('TESTER@example.invalid', 'test-password-fixed'), true)
    assert.equal(validarCredencialesPruebas('tester@example.invalid', 'wrong-password'), false)

    const token = crearSesionPruebas()
    assert.equal(validarSesionPruebas(token)?.email, 'tester@example.invalid')
    assert.equal(validarSesionPruebas(`${token}x`), null)
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
})
