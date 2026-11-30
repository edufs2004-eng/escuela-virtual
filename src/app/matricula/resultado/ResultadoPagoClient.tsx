'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Clock3, RefreshCw, ShieldAlert } from 'lucide-react'

const MATRICULA_FLOW_STORAGE_KEY = 'escencia-matricula-flow'
const MATRICULA_PENDING_STORAGE_KEY = 'escencia-matricula-pending'
const MAX_POLLING_MS = 2 * 60 * 1000
const POLLING_INTERVAL_MS = 3000

const ESTADOS_PAGO = [
  'creado',
  'pendiente',
  'pagado',
  'rechazado',
  'anulado',
  'requiere_revision',
  'devuelto',
  'error_creacion',
] as const

type EstadoPago = typeof ESTADOS_PAGO[number]

interface EstadoPagoResponse {
  estado: EstadoPago
  cuenta_lista: boolean
  acceso_enviado: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEstadoPago(value: unknown): EstadoPagoResponse | null {
  if (
    !isRecord(value)
    || typeof value.estado !== 'string'
    || !ESTADOS_PAGO.includes(value.estado as EstadoPago)
    || typeof value.cuenta_lista !== 'boolean'
    || typeof value.acceso_enviado !== 'boolean'
  ) {
    return null
  }

  return {
    estado: value.estado as EstadoPago,
    cuenta_lista: value.cuenta_lista,
    acceso_enviado: value.acceso_enviado,
  }
}

export default function ResultadoPagoClient({ pagoId }: { pagoId: string | null }) {
  const [payment, setPayment] = useState<EstadoPagoResponse | null>(null)
  const [timedOut, setTimedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(Boolean(pagoId))

  useEffect(() => {
    if (!pagoId) {
      setChecking(false)
      return
    }

    let stopped = false
    let timer: number | undefined
    const startedAt = Date.now()
    let localStateCleared = false

    const clearLocalEnrollmentState = () => {
      if (localStateCleared) return
      localStateCleared = true
      try {
        localStorage.removeItem(MATRICULA_FLOW_STORAGE_KEY)
        localStorage.removeItem(MATRICULA_PENDING_STORAGE_KEY)
      } catch (storageError) {
        console.error('No se pudo limpiar el estado local de matrícula:', storageError)
      }
    }

    const checkPayment = async () => {
      if (stopped) return
      const elapsed = Date.now() - startedAt
      if (elapsed >= MAX_POLLING_MS) {
        setTimedOut(true)
        setChecking(false)
        return
      }

      try {
        const response = await fetch(
          `/api/pagos/flow/estado?pago=${encodeURIComponent(pagoId)}`,
          { cache: 'no-store', signal: AbortSignal.timeout(10000) },
        )
        const result: unknown = await response.json()
        if (!response.ok) {
          const message = isRecord(result) && typeof result.error === 'string'
            ? result.error
            : 'No se pudo consultar el pago.'
          throw new Error(message)
        }

        const currentPayment = parseEstadoPago(result)
        if (!currentPayment) throw new Error('El estado del pago tiene un formato inválido.')

        setPayment(currentPayment)
        setError(null)
        if (currentPayment.estado === 'pagado') clearLocalEnrollmentState()

        const terminal = [
          'rechazado',
          'anulado',
          'requiere_revision',
          'devuelto',
          'error_creacion',
        ].includes(currentPayment.estado)
        const confirmed = currentPayment.estado === 'pagado'
          && currentPayment.acceso_enviado
        if (terminal || confirmed) {
          setChecking(false)
          return
        }

        if (Date.now() - startedAt >= MAX_POLLING_MS) {
          setTimedOut(true)
          setChecking(false)
          return
        }
        timer = window.setTimeout(checkPayment, POLLING_INTERVAL_MS)
      } catch (requestError) {
        setError(requestError instanceof Error
          ? requestError.message
          : 'No se pudo consultar el pago.')
        if (Date.now() - startedAt >= MAX_POLLING_MS) {
          setTimedOut(true)
          setChecking(false)
          return
        }
        timer = window.setTimeout(checkPayment, POLLING_INTERVAL_MS)
      }
    }

    void checkPayment()
    return () => {
      stopped = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [pagoId])

  const status = payment?.estado
  const approvedAndAccessSent = status === 'pagado' && payment?.acceso_enviado === true
  const waiting = status === 'creado' || status === 'pendiente'
  const icon = approvedAndAccessSent
    ? <CheckCircle2 className="h-8 w-8 text-[#3D7A56]" aria-hidden="true" />
    : waiting || (status === 'pagado' && payment?.acceso_enviado === false)
      ? <Clock3 className="h-8 w-8 text-[#4B8ECB]" aria-hidden="true" />
      : <ShieldAlert className="h-8 w-8 text-[#F5D372]" aria-hidden="true" />

  let message = 'Estamos consultando el estado de tu pago…'
  if (!pagoId) {
    message = 'No encontramos un identificador de pago válido.'
  } else if (approvedAndAccessSent) {
    message = '¡Matrícula confirmada! Enviamos al correo del apoderado un enlace para crear la contraseña. El usuario para iniciar sesión será el correo del estudiante.'
  } else if (status === 'pagado') {
    message = 'Pago recibido. Estamos creando la cuenta del estudiante…'
  } else if (waiting) {
    message = 'Esperando la confirmación de Flow…'
  } else if (status === 'rechazado' || status === 'anulado') {
    message = 'El pago no se completó.'
  } else if (status === 'requiere_revision') {
    message = 'Recibimos tu pago, pero necesitamos revisarlo. Te contactaremos.'
  } else if (status === 'devuelto') {
    message = 'Este pago fue devuelto. Si tienes dudas, contacta al colegio.'
  } else if (status === 'error_creacion') {
    message = 'No pudimos iniciar el pago. Vuelve a la matrícula para intentarlo nuevamente.'
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42] sm:px-6 lg:px-8">
      <section className="mx-auto mt-12 max-w-2xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <div className="flex flex-col items-center text-center">
          {icon}
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">Resultado del pago</h1>
          <p role="status" aria-live="polite" className="mt-5 text-base leading-7">
            {message}
          </p>

          {checking && (
            <p className="mt-5 inline-flex items-center gap-2 text-sm text-[var(--brand-subtext)]">
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Actualizando cada 3 segundos
            </p>
          )}

          {error && (
            <p role="alert" className="mt-5 rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm text-[#9F3030]">
              {error}
            </p>
          )}

          {timedOut && waiting && (
            <p className="mt-5 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
              Si no completaste el pago, vuelve a la matrícula para intentarlo mientras tu reserva siga vigente.
            </p>
          )}

          {(status === 'rechazado' || status === 'anulado' || status === 'error_creacion' || !pagoId) && (
            <Link
              href="/matricula"
              className="mt-7 inline-flex rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
            >
              Volver a la matrícula
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
