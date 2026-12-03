'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Clock3, LockKeyhole, RefreshCw, ShieldAlert } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import PasosMatricula from '@/components/matricula/PasosMatricula'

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

function hrefSoporte(motivo: 'pago' | 'contrasena' | 'otro', pagoId: string | null) {
  return `/soporte?motivo=${motivo}${pagoId ? `&pago=${encodeURIComponent(pagoId)}` : ''}`
}

interface EstadoPagoResponse {
  estado: EstadoPago
  cuenta_lista: boolean
  reserva_id: string
}

interface EstadoCuentaResponse {
  estudiante_email: string
  cuenta_lista: boolean
  cuenta_activada: boolean
  retracto_guardado: boolean
  apoderado_email: string
}

const BANCOS = [
  'BancoEstado',
  'Banco de Chile / Edwards',
  'Banco Santander',
  'Banco BCI',
  'Scotiabank',
  'Banco Itaú',
  'Banco Falabella',
  'Banco Ripley',
  'Banco Security',
  'Banco BICE',
  'Banco Consorcio',
  'Banco Internacional',
  'Coopeuch',
  'Tenpo',
  'Mercado Pago',
  'MACH',
  'Otro',
]

const TIPOS_CUENTA = [
  { value: 'corriente', label: 'Cuenta corriente' },
  { value: 'vista', label: 'Cuenta vista / CuentaRUT / chequera electrónica' },
  { value: 'ahorro', label: 'Cuenta de ahorro' },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEstadoPago(value: unknown): EstadoPagoResponse | null {
  if (
    !isRecord(value)
    || typeof value.estado !== 'string'
    || !ESTADOS_PAGO.includes(value.estado as EstadoPago)
    || typeof value.cuenta_lista !== 'boolean'
    || typeof value.reserva_id !== 'string'
  ) {
    return null
  }

  return {
    estado: value.estado as EstadoPago,
    cuenta_lista: value.cuenta_lista,
    reserva_id: value.reserva_id,
  }
}

function parseEstadoCuenta(value: unknown): EstadoCuentaResponse | null {
  if (
    !isRecord(value)
    || typeof value.estudiante_email !== 'string'
    || typeof value.cuenta_lista !== 'boolean'
    || typeof value.cuenta_activada !== 'boolean'
    || typeof value.retracto_guardado !== 'boolean'
    || typeof value.apoderado_email !== 'string'
  ) {
    return null
  }

  return {
    estudiante_email: value.estudiante_email,
    cuenta_lista: value.cuenta_lista,
    cuenta_activada: value.cuenta_activada,
    retracto_guardado: value.retracto_guardado,
    apoderado_email: value.apoderado_email,
  }
}

function mensajeError(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.error === 'string' ? value.error : fallback
}

export default function ResultadoPagoClient({ pagoId }: { pagoId: string | null }) {
  const router = useRouter()
  const [payment, setPayment] = useState<EstadoPagoResponse | null>(null)
  const [timedOut, setTimedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(Boolean(pagoId))
  const [accountState, setAccountState] = useState<
    'idle' | 'loading' | 'retracto' | 'form' | 'already-created' | 'unavailable' | 'error'
  >('idle')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [studentEmail, setStudentEmail] = useState('')
  const [apoderadoEmail, setApoderadoEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [submittingPassword, setSubmittingPassword] = useState(false)
  const [retractoBanco, setRetractoBanco] = useState('')
  const [retractoNombreBanco, setRetractoNombreBanco] = useState('')
  const [retractoTipoCuenta, setRetractoTipoCuenta] = useState('')
  const [retractoNumeroCuenta, setRetractoNumeroCuenta] = useState('')
  const [retractoTitularNombre, setRetractoTitularNombre] = useState('')
  const [retractoTitularRut, setRetractoTitularRut] = useState('')
  const [retractoCorreo, setRetractoCorreo] = useState('')
  const [submittingRetracto, setSubmittingRetracto] = useState(false)
  const [retractoCampoError, setRetractoCampoError] = useState<string | null>(null)
  const bancoRef = useRef<HTMLSelectElement>(null)
  const nombreBancoRef = useRef<HTMLInputElement>(null)
  const tipoCuentaRef = useRef<HTMLSelectElement>(null)
  const numeroCuentaRef = useRef<HTMLInputElement>(null)
  const titularNombreRef = useRef<HTMLInputElement>(null)
  const titularRutRef = useRef<HTMLInputElement>(null)
  const correoRetractoRef = useRef<HTMLInputElement>(null)

  const consultarCuenta = useCallback(async (reservaId: string) => {
    setAccountState('loading')
    setAccountError(null)
    try {
      const response = await fetch(`/api/matricula/reservas/${reservaId}/cuenta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'estado' }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      })
      const result: unknown = await response.json()

      if (response.status === 401 || response.status === 404) {
        setAccountState('unavailable')
        return
      }
      if (!response.ok) {
        throw new Error(mensajeError(result, 'No se pudo consultar la cuenta del estudiante.'))
      }

      const account = parseEstadoCuenta(result)
      if (!account || !account.cuenta_lista) {
        throw new Error('La cuenta del estudiante todavía no está disponible.')
      }

      setStudentEmail(account.estudiante_email)
      if (account.cuenta_activada) {
        setAccountState('already-created')
      } else if (!account.retracto_guardado) {
        setApoderadoEmail(account.apoderado_email)
        setRetractoCorreo(account.apoderado_email)
        setAccountState('retracto')
      } else {
        setAccountState('form')
      }
    } catch (requestError) {
      setAccountError(requestError instanceof Error
        ? requestError.message
        : 'No se pudo consultar la cuenta del estudiante.')
      setAccountState('error')
    }
  }, [])

  const enfocarCampoRetracto = (campo: string | null) => {
    switch (campo) {
      case 'banco':
        if (retractoBanco === 'Otro') nombreBancoRef.current?.focus()
        else bancoRef.current?.focus()
        break
      case 'nombre_banco':
        nombreBancoRef.current?.focus()
        break
      case 'tipo_cuenta':
        tipoCuentaRef.current?.focus()
        break
      case 'numero_cuenta':
        numeroCuentaRef.current?.focus()
        break
      case 'titular_nombre':
        titularNombreRef.current?.focus()
        break
      case 'titular_rut':
        titularRutRef.current?.focus()
        break
      case 'correo':
        correoRetractoRef.current?.focus()
        break
      default:
        break
    }
  }

  const limpiarErrorRetracto = () => {
    setAccountError(null)
    setRetractoCampoError(null)
  }

  useEffect(() => {
    if (!pagoId) {
      setChecking(false)
      return
    }

    let stopped = false
    let timer: number | undefined
    const startedAt = Date.now()
    let localStateCleared = false
    let waitingForAccount = false
    let accountStateRequested = false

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
      if (elapsed >= MAX_POLLING_MS && !waitingForAccount) {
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

        if (['rechazado', 'anulado', 'requiere_revision', 'devuelto', 'error_creacion']
          .includes(currentPayment.estado)) {
          setChecking(false)
          return
        }

        if (currentPayment.estado === 'pagado' && !currentPayment.cuenta_lista) {
          waitingForAccount = true
          setChecking(true)
          timer = window.setTimeout(checkPayment, POLLING_INTERVAL_MS)
          return
        }

        if (currentPayment.estado === 'pagado' && currentPayment.cuenta_lista) {
          waitingForAccount = false
          setChecking(false)
          if (!accountStateRequested) {
            accountStateRequested = true
            await consultarCuenta(currentPayment.reserva_id)
          }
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
        if (Date.now() - startedAt >= MAX_POLLING_MS && !waitingForAccount) {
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
  }, [consultarCuenta, pagoId])

  const guardarRetracto = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAccountError(null)
    setRetractoCampoError(null)

    if (!payment) {
      setAccountError('No se pudo verificar el pago. Actualiza la página.')
      return
    }

    setSubmittingRetracto(true)
    try {
      const response = await fetch(`/api/matricula/reservas/${payment.reserva_id}/cuenta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'guardar_retracto',
          datos: {
            banco: retractoBanco === 'Otro' ? retractoNombreBanco.trim() : retractoBanco,
            tipo_cuenta: retractoTipoCuenta,
            numero_cuenta: retractoNumeroCuenta.trim(),
            titular_nombre: retractoTitularNombre.trim(),
            titular_rut: retractoTitularRut.trim(),
            correo: retractoCorreo.trim(),
          },
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      const result: unknown = await response.json()

      if (response.status === 401 || response.status === 404) {
        setAccountState('unavailable')
        return
      }
      if (response.status === 400) {
        setAccountError(mensajeError(result, 'Los datos del formulario no son válidos.'))
        const campo = isRecord(result) && typeof result.campo === 'string'
          ? result.campo
          : null
        setRetractoCampoError(campo)
        enfocarCampoRetracto(campo)
        return
      }
      if (!response.ok) {
        throw new Error(mensajeError(result, 'No se pudieron guardar los datos bancarios.'))
      }
      if (!isRecord(result) || result.ok !== true) {
        throw new Error('No se pudo confirmar el guardado de los datos bancarios.')
      }

      setRetractoBanco('')
      setRetractoNombreBanco('')
      setRetractoTipoCuenta('')
      setRetractoNumeroCuenta('')
      setRetractoTitularNombre('')
      setRetractoTitularRut('')
      setRetractoCorreo('')
      setAccountState('form')
    } catch (requestError) {
      setAccountError(requestError instanceof Error
        ? requestError.message
        : 'No se pudieron guardar los datos bancarios.')
    } finally {
      setSubmittingRetracto(false)
    }
  }

  const crearContrasena = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAccountError(null)

    const length = Array.from(password).length
    if (length < 8 || length > 72) {
      setAccountError('La contraseña debe tener entre 8 y 72 caracteres.')
      return
    }
    if (password !== passwordConfirmation) {
      setAccountError('Las contraseñas no coinciden.')
      return
    }
    if (!payment || !studentEmail) {
      setAccountError('No se pudo verificar la cuenta del estudiante. Actualiza la página.')
      return
    }

    setSubmittingPassword(true)
    try {
      const response = await fetch(`/api/matricula/reservas/${payment.reserva_id}/cuenta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'crear', password }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      const result: unknown = await response.json()

      if (response.status === 401 || response.status === 404) {
        setAccountState('unavailable')
        return
      }
      if (
        response.status === 409
        && isRecord(result)
        && result.paso === 'retracto'
      ) {
        setRetractoCorreo(apoderadoEmail)
        setPassword('')
        setPasswordConfirmation('')
        setAccountError(null)
        setRetractoCampoError(null)
        setAccountState('retracto')
        return
      }
      if (!response.ok) {
        setAccountError(mensajeError(result, 'No se pudo crear la contraseña. Intenta nuevamente.'))
        return
      }
      if (
        !isRecord(result)
        || result.ok !== true
        || result.estudiante_email !== studentEmail
      ) {
        throw new Error('La respuesta de activación no es válida.')
      }

      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({
        email: studentEmail,
        password,
      })
      if (signInError) {
        console.error('La contraseña se creó, pero no se pudo iniciar sesión automáticamente:', {
          code: signInError.code,
        })
        setAccountState('already-created')
        setAccountError('La contraseña se creó, pero no se pudo iniciar sesión automáticamente. Inicia sesión con el correo del estudiante.')
        return
      }

      router.replace('/alumno')
    } catch (requestError) {
      setAccountError(requestError instanceof Error
        ? requestError.message
        : 'No se pudo crear la contraseña. Intenta nuevamente.')
    } finally {
      setSubmittingPassword(false)
    }
  }

  const status = payment?.estado
  const waiting = status === 'creado' || status === 'pendiente'
  const paymentApproved = status === 'pagado'
  const icon = accountState === 'already-created'
    || accountState === 'form'
    || accountState === 'retracto'
    ? <CheckCircle2 className="h-8 w-8 text-[#3D7A56]" aria-hidden="true" />
    : waiting || paymentApproved || accountState === 'loading'
      ? <Clock3 className="h-8 w-8 text-[#4B8ECB]" aria-hidden="true" />
      : <ShieldAlert className="h-8 w-8 text-[#F5D372]" aria-hidden="true" />

  let message = 'Estamos consultando el estado de tu pago…'
  if (!pagoId) {
    message = 'No encontramos un identificador de pago válido.'
  } else if (paymentApproved && !payment?.cuenta_lista) {
    message = 'Pago recibido. Estamos creando la cuenta del estudiante…'
  } else if (paymentApproved && accountState === 'loading') {
    message = 'Pago recibido. Estamos preparando la activación de la cuenta…'
  } else if (paymentApproved && accountState === 'retracto') {
    message = '¡Pago confirmado! Antes de crear la contraseña, indícanos una cuenta para devoluciones.'
  } else if (paymentApproved && accountState === 'form') {
    message = '¡Matrícula confirmada! Crea la contraseña del estudiante para iniciar sesión.'
  } else if (paymentApproved && accountState === 'already-created') {
    message = 'La contraseña ya fue creada. Inicia sesión con el correo del estudiante.'
  } else if (paymentApproved && accountState === 'unavailable') {
    message = 'Tu matrícula está confirmada. Para crear la contraseña, abre esta página en el mismo navegador donde pagaste o escríbenos a'
  } else if (paymentApproved && accountState === 'error') {
    message = 'No se pudo consultar la activación de la cuenta del estudiante.'
  } else if (waiting) {
    message = 'Esperando la confirmación de Flow…'
  } else if (status === 'rechazado' || status === 'anulado') {
    message = 'El pago no se completó.'
  } else if (status === 'requiere_revision') {
    message = 'Recibimos tu pago, pero necesitamos revisarlo. Te contactaremos.'
  } else if (status === 'devuelto') {
    message = 'Este pago fue devuelto. Si tienes dudas,'
  } else if (status === 'error_creacion') {
    message = 'No pudimos iniciar el pago. Vuelve a la matrícula para intentarlo nuevamente.'
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42] sm:px-6 lg:px-8">
      {paymentApproved && (
        <div className="mx-auto max-w-2xl">
          <PasosMatricula actual={6} />
        </div>
      )}
      <section className="mx-auto mt-12 max-w-2xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <div className="flex flex-col items-center text-center">
          {icon}
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight">Resultado del pago</h1>
          <p role="status" aria-live="polite" className="mt-5 text-base leading-7">
            {message}
            {paymentApproved && accountState === 'unavailable' && (
              <> <Link href={hrefSoporte('contrasena', pagoId)} className="font-semibold text-[#4B8ECB] underline">soporte del colegio</Link>.</>
            )}
            {status === 'devuelto' && (
              <> <Link href={hrefSoporte('otro', pagoId)} className="font-semibold text-[#4B8ECB] underline">contacta al colegio</Link>.</>
            )}
          </p>

          {(status === 'rechazado' || status === 'anulado' || status === 'error_creacion') && (
            <p className="mt-3 text-sm leading-6">
              ¿Se descontó dinero o algo falló?{' '}
              <Link href={hrefSoporte('pago', pagoId)} className="font-semibold text-[#1F5683] underline">
                Reporta un problema
              </Link>
            </p>
          )}

          {paymentApproved && accountState === 'error' && (
            <p className="mt-3 text-sm leading-6">
              <Link href={hrefSoporte('contrasena', pagoId)} className="font-semibold text-[#1F5683] underline">
                Reporta un problema
              </Link>
            </p>
          )}

          {(checking || accountState === 'loading') && (
            <p className="mt-5 inline-flex items-center gap-2 text-sm text-[var(--brand-subtext)]">
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              {checking ? 'Actualizando cada 3 segundos' : 'Consultando la activación…'}
            </p>
          )}

          {(error || accountError) && (
            <p role="alert" className="mt-5 rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm text-[#9F3030]">
              {accountError ?? error}
            </p>
          )}

          {paymentApproved && accountState === 'retracto' && (
            <form onSubmit={guardarRetracto} className="mt-8 w-full max-w-md space-y-5 text-left">
              <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                Paso 6.1 · Datos para devoluciones
              </p>
              <h2 className="text-center text-xl font-bold">Datos para devoluciones</h2>
              <p className="text-sm leading-6 text-slate-700">
                En caso de que usted necesite retractarse, de acuerdo a los términos y condiciones de nuestro servicio y a fin de no demorar la reserva de pago, por favor indíquenos los datos de transferencia de su cuenta bancaria.
              </p>
              <p className="text-xs leading-5 text-slate-500">
                Usaremos estos datos solo para devolverle dinero cuando corresponda.
              </p>

              <div>
                <label htmlFor="refund-bank" className="mb-1.5 block text-sm font-semibold">
                  Banco
                </label>
                <select
                  ref={bancoRef}
                  id="refund-bank"
                  value={retractoBanco}
                  onChange={(event) => {
                    setRetractoBanco(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  aria-invalid={retractoCampoError === 'banco'}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                >
                  <option value="" disabled>Selecciona un banco</option>
                  {BANCOS.map((banco) => (
                    <option key={banco} value={banco}>{banco}</option>
                  ))}
                </select>
                {retractoBanco === 'Otro' && (
                  <div className="mt-4">
                    <label htmlFor="refund-bank-name" className="mb-1.5 block text-sm font-semibold">
                      Nombre del banco
                    </label>
                    <input
                      ref={nombreBancoRef}
                      id="refund-bank-name"
                      type="text"
                      value={retractoNombreBanco}
                      onChange={(event) => {
                        setRetractoNombreBanco(event.target.value)
                        limpiarErrorRetracto()
                      }}
                      maxLength={254}
                      autoComplete="off"
                      aria-invalid={retractoCampoError === 'nombre_banco'
                        || (retractoCampoError === 'banco' && retractoBanco === 'Otro')}
                      required
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="refund-account-type" className="mb-1.5 block text-sm font-semibold">
                  Tipo de cuenta
                </label>
                <select
                  ref={tipoCuentaRef}
                  id="refund-account-type"
                  value={retractoTipoCuenta}
                  onChange={(event) => {
                    setRetractoTipoCuenta(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  aria-invalid={retractoCampoError === 'tipo_cuenta'}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                >
                  <option value="" disabled>Selecciona el tipo de cuenta</option>
                  {TIPOS_CUENTA.map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="refund-account-number" className="mb-1.5 block text-sm font-semibold">
                  Número de cuenta
                </label>
                <input
                  ref={numeroCuentaRef}
                  id="refund-account-number"
                  type="text"
                  inputMode="numeric"
                  value={retractoNumeroCuenta}
                  onChange={(event) => {
                    setRetractoNumeroCuenta(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  maxLength={25}
                  autoComplete="off"
                  aria-invalid={retractoCampoError === 'numero_cuenta'}
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>

              <div>
                <label htmlFor="refund-holder-name" className="mb-1.5 block text-sm font-semibold">
                  Nombre del titular
                </label>
                <input
                  ref={titularNombreRef}
                  id="refund-holder-name"
                  type="text"
                  value={retractoTitularNombre}
                  onChange={(event) => {
                    setRetractoTitularNombre(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  maxLength={120}
                  autoComplete="name"
                  aria-invalid={retractoCampoError === 'titular_nombre'}
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>

              <div>
                <label htmlFor="refund-holder-rut" className="mb-1.5 block text-sm font-semibold">
                  RUT del titular
                </label>
                <input
                  ref={titularRutRef}
                  id="refund-holder-rut"
                  type="text"
                  value={retractoTitularRut}
                  onChange={(event) => {
                    setRetractoTitularRut(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  placeholder="12.345.678-9"
                  maxLength={12}
                  autoComplete="off"
                  aria-invalid={retractoCampoError === 'titular_rut'}
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>

              <div>
                <label htmlFor="refund-email" className="mb-1.5 block text-sm font-semibold">
                  Correo electrónico
                </label>
                <input
                  ref={correoRetractoRef}
                  id="refund-email"
                  type="email"
                  value={retractoCorreo}
                  onChange={(event) => {
                    setRetractoCorreo(event.target.value)
                    limpiarErrorRetracto()
                  }}
                  maxLength={254}
                  autoComplete="email"
                  aria-invalid={retractoCampoError === 'correo'}
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingRetracto}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#2E6DA4] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submittingRetracto ? 'Guardando…' : 'Guardar y continuar'}
              </button>
            </form>
          )}

          {paymentApproved && accountState === 'form' && (
            <form onSubmit={crearContrasena} className="mt-8 w-full max-w-md space-y-5 text-left">
              <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                Paso 6.2 · Contraseña del estudiante
              </p>
              <h2 className="text-center text-xl font-bold">Crea la contraseña del estudiante</h2>
              <div>
                <label htmlFor="student-email" className="mb-1.5 block text-sm font-semibold">
                  Usuario del estudiante
                </label>
                <input
                  id="student-email"
                  type="email"
                  value={studentEmail}
                  readOnly
                  autoComplete="username"
                  className="w-full rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-700"
                />
              </div>
              <div>
                <label htmlFor="student-password" className="mb-1.5 block text-sm font-semibold">
                  Contraseña (8 a 72 caracteres)
                </label>
                <input
                  id="student-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>
              <div>
                <label htmlFor="student-password-confirmation" className="mb-1.5 block text-sm font-semibold">
                  Repite la contraseña
                </label>
                <input
                  id="student-password-confirmation"
                  type="password"
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#5B9CD8]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingPassword}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2E6DA4] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1F5683] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                {submittingPassword ? 'Guardando contraseña…' : 'Crear contraseña e ingresar'}
              </button>
            </form>
          )}

          {paymentApproved && accountState === 'error' && payment && (
            <button
              type="button"
              onClick={() => void consultarCuenta(payment.reserva_id)}
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Volver a consultar
            </button>
          )}

          {paymentApproved && accountState === 'already-created' && (
            <Link
              href="/login"
              className="mt-7 inline-flex rounded-xl bg-[#2E6DA4] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1F5683]"
            >
              Ir a iniciar sesión
            </Link>
          )}

          {timedOut && waiting && (
            <p className="mt-5 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm leading-6">
              Si no completaste el pago, vuelve a la matrícula para intentarlo mientras tu reserva siga vigente.
            </p>
          )}

          {(status === 'rechazado' || status === 'anulado' || status === 'error_creacion' || !pagoId) && (
            <Link
              href="/matricula"
              className="mt-7 inline-flex rounded-xl bg-[#2E6DA4] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1F5683]"
            >
              Volver a la matrícula
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
