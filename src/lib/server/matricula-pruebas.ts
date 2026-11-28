import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const MATRICULA_PRUEBAS_COOKIE = 'matricula_pruebas_session'
export const MATRICULA_PRUEBAS_SESSION_SECONDS = 4 * 60 * 60

interface ConfiguracionPruebas {
  email: string
  password: string
  sessionSecret: string
  amount: number
}

interface SesionPruebas {
  email: string
  expiresAt: number
}

export function matriculaPruebasHabilitada() {
  return process.env.VERCEL_ENV === 'preview'
    && process.env.MATRICULA_PRUEBAS_ENABLED === 'true'
}

export function obtenerConfiguracionPruebas(): ConfiguracionPruebas {
  if (!matriculaPruebasHabilitada()) {
    throw new Error('El entorno de pruebas de matrícula no está habilitado.')
  }

  const email = process.env.MATRICULA_PRUEBAS_EMAIL?.trim().toLowerCase()
  const password = process.env.MATRICULA_PRUEBAS_PASSWORD
  const sessionSecret = process.env.MATRICULA_PRUEBAS_SESSION_SECRET
  const amount = Number(process.env.MATRICULA_PRUEBAS_MONTO_CLP)

  if (
    !email
    || !email.includes('@')
    || !password
    || !sessionSecret
    || Buffer.byteLength(sessionSecret) < 32
    || !Number.isSafeInteger(amount)
    || amount <= 0
  ) {
    throw new Error('Falta configurar el acceso y monto del entorno de pruebas.')
  }

  return { email, password, sessionSecret, amount }
}

function compararConstante(a: string, b: string) {
  const hashA = createHash('sha256').update(a).digest()
  const hashB = createHash('sha256').update(b).digest()
  return timingSafeEqual(hashA, hashB)
}

export function validarCredencialesPruebas(email: string, password: string) {
  const config = obtenerConfiguracionPruebas()
  return compararConstante(email.trim().toLowerCase(), config.email)
    && compararConstante(password, config.password)
}

function firmarPayload(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

export function crearSesionPruebas(): string {
  const config = obtenerConfiguracionPruebas()
  const payload = Buffer.from(JSON.stringify({
    email: config.email,
    expiresAt: Math.floor(Date.now() / 1000) + MATRICULA_PRUEBAS_SESSION_SECONDS,
  } satisfies SesionPruebas)).toString('base64url')

  return `${payload}.${firmarPayload(payload, config.sessionSecret)}`
}

export function validarSesionPruebas(token: string | undefined): SesionPruebas | null {
  if (!token || !matriculaPruebasHabilitada()) return null

  try {
    const config = obtenerConfiguracionPruebas()
    const [payload, signature, extra] = token.split('.')
    if (!payload || !signature || extra !== undefined) return null

    const expectedSignature = Buffer.from(firmarPayload(payload, config.sessionSecret), 'base64url')
    const suppliedSignature = Buffer.from(signature, 'base64url')
    if (
      suppliedSignature.length !== expectedSignature.length
      || !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      return null
    }

    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown
    if (
      typeof session !== 'object'
      || session === null
      || !('email' in session)
      || session.email !== config.email
      || !('expiresAt' in session)
      || typeof session.expiresAt !== 'number'
      || session.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null
    }

    return session as SesionPruebas
  } catch {
    return null
  }
}
