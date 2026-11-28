'use client'

import { useEffect, useState, type FormEvent } from 'react'
import {
  NIVELES_MATRICULA_PRUEBA,
  RAMOS_MATRICULA_PRUEBA,
} from '@/lib/matricula-pruebas'

type SeleccionesPrueba = Record<string, string>

const SELECCIONES_INICIALES: SeleccionesPrueba = {
  Matemáticas: RAMOS_MATRICULA_PRUEBA[0].horarios[0],
  Lenguaje: RAMOS_MATRICULA_PRUEBA[1].horarios[0],
  Inglés: RAMOS_MATRICULA_PRUEBA[2].horarios[0],
  Ciencias: RAMOS_MATRICULA_PRUEBA[3].horarios[0],
  Historia: RAMOS_MATRICULA_PRUEBA[4].horarios[0],
}

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function formatClp(value: number) {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(value)
}

export default function MatriculaPruebasClient() {
  const [revisandoSesion, setRevisandoSesion] = useState(true)
  const [autenticado, setAutenticado] = useState(false)
  const [email, setEmail] = useState('')
  const [monto, setMonto] = useState(0)
  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [nivel, setNivel] = useState<typeof NIVELES_MATRICULA_PRUEBA[number]>(NIVELES_MATRICULA_PRUEBA[0])
  const [selecciones, setSelecciones] = useState(SELECCIONES_INICIALES)
  const [etapa, setEtapa] = useState<'seleccion' | 'pago'>('seleccion')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void fetch('/api/matricula/pruebas/sesion', { cache: 'no-store' })
      .then(async (response) => {
        const result: unknown = await response.json()
        if (!active) return
        if (response.ok && esObjeto(result)) {
          setAutenticado(result.autenticado === true)
          setEmail(typeof result.email === 'string' ? result.email : '')
          setMonto(typeof result.monto_clp === 'number' ? result.monto_clp : 0)
        } else if (response.status !== 404) {
          setError(esObjeto(result) && typeof result.error === 'string'
            ? result.error
            : 'No se pudo revisar el acceso de prueba.')
        }
      })
      .catch(() => {
        if (active) setError('No se pudo revisar el acceso de prueba.')
      })
      .finally(() => {
        if (active) setRevisandoSesion(false)
      })

    return () => {
      active = false
    }
  }, [])

  const iniciarSesion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setCargando(true)
    setError(null)
    try {
      const response = await fetch('/api/matricula/pruebas/sesion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: correo, password: contrasena }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        setError(esObjeto(result) && typeof result.error === 'string'
          ? result.error
          : 'No se pudo iniciar sesión.')
        return
      }

      const sessionResponse = await fetch('/api/matricula/pruebas/sesion', { cache: 'no-store' })
      const session: unknown = await sessionResponse.json()
      if (!sessionResponse.ok || !esObjeto(session) || session.autenticado !== true) {
        setError('No se pudo validar la sesión de pruebas.')
        return
      }
      setAutenticado(true)
      setEmail(typeof session.email === 'string' ? session.email : correo)
      setMonto(typeof session.monto_clp === 'number' ? session.monto_clp : 0)
      setContrasena('')
    } catch {
      setError('No se pudo conectar con el entorno de pruebas.')
    } finally {
      setCargando(false)
    }
  }

  const cerrarSesion = async () => {
    setCargando(true)
    try {
      await fetch('/api/matricula/pruebas/sesion', { method: 'DELETE' })
      setAutenticado(false)
      setEtapa('seleccion')
    } finally {
      setCargando(false)
    }
  }

  const iniciarPago = async () => {
    setCargando(true)
    setError(null)
    try {
      const response = await fetch('/api/matricula/pruebas/pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nivel, selecciones }),
        cache: 'no-store',
      })
      const result: unknown = await response.json()
      if (
        !response.ok
        || !esObjeto(result)
        || typeof result.redirectUrl !== 'string'
      ) {
        setError(esObjeto(result) && typeof result.error === 'string'
          ? result.error
          : 'No se pudo abrir el checkout de Flow.')
        return
      }

      window.location.assign(result.redirectUrl)
    } catch {
      setError('No se pudo conectar con Flow Sandbox.')
    } finally {
      setCargando(false)
    }
  }

  if (revisandoSesion) {
    return <main className="min-h-screen bg-[#EAF2F8] p-8 text-center">Verificando acceso de pruebas...</main>
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42] sm:px-6">
      <section className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="rounded-full bg-[#F5D372]/30 px-3 py-1 text-xs font-bold uppercase">
              Solo Vercel Preview
            </span>
            <h1 className="mt-4 text-3xl font-extrabold">Prueba aislada de matrícula</h1>
            <p className="mt-2 text-sm text-[var(--brand-subtext)]">
              Usa horarios ficticios y abre Flow Sandbox. No lee ni escribe datos en Supabase.
            </p>
          </div>
          {autenticado && (
            <button
              type="button"
              onClick={() => void cerrarSesion()}
              disabled={cargando}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              Cerrar sesión
            </button>
          )}
        </div>

        {!autenticado ? (
          <form onSubmit={(event) => void iniciarSesion(event)} className="mt-8 grid gap-4">
            <label className="text-sm font-semibold">
              Correo de pruebas
              <input
                type="email"
                autoComplete="username"
                value={correo}
                onChange={(event) => setCorreo(event.target.value)}
                required
                className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal"
              />
            </label>
            <label className="text-sm font-semibold">
              Contraseña
              <input
                type="password"
                autoComplete="current-password"
                value={contrasena}
                onChange={(event) => setContrasena(event.target.value)}
                required
                className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal"
              />
            </label>
            <button
              type="submit"
              disabled={cargando}
              className="rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
            >
              {cargando ? 'Validando...' : 'Entrar al entorno de pruebas'}
            </button>
          </form>
        ) : (
          <>
            <div className="mt-6 rounded-xl border border-[#71C997]/40 bg-[#71C997]/10 p-4 text-sm">
              Sesión de prueba: <strong>{email}</strong>. Los cambios y el checkout no crean matrícula ni reserva.
            </div>

            {etapa === 'seleccion' ? (
              <div className="mt-8 space-y-5">
                <label className="block text-sm font-semibold">
                  Nivel ficticio
                  <select
                    value={nivel}
                    onChange={(event) => setNivel(event.target.value as typeof nivel)}
                    className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal"
                  >
                    {NIVELES_MATRICULA_PRUEBA.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>

                <h2 className="text-lg font-bold">Horarios de demostración</h2>
                {RAMOS_MATRICULA_PRUEBA.map((ramo) => (
                  <label key={ramo.asignatura} className="block text-sm font-semibold">
                    {ramo.asignatura}
                    <select
                      value={selecciones[ramo.asignatura]}
                      onChange={(event) => setSelecciones((current) => ({
                        ...current,
                        [ramo.asignatura]: event.target.value,
                      }))}
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal"
                    >
                      {ramo.horarios.map((horario) => (
                        <option key={horario} value={horario}>{horario}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => setEtapa('pago')}
                  className="w-full rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white"
                >
                  Continuar directo al pago
                </button>
              </div>
            ) : (
              <div className="mt-8">
                <h2 className="text-xl font-bold">Resumen de prueba</h2>
                <p className="mt-2 text-sm">Nivel: <strong>{nivel}</strong></p>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                  {RAMOS_MATRICULA_PRUEBA.map((ramo) => (
                    <li key={ramo.asignatura} className="rounded-lg bg-[#F8FBFD] p-3 text-sm">
                      <strong>{ramo.asignatura}:</strong> {selecciones[ramo.asignatura]}
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-lg">
                  Monto de prueba: <strong>{formatClp(monto)}</strong>
                </p>
                <p className="mt-2 rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                  Se creará una orden en Flow Sandbox con un identificador temporal. No se guardará en Supabase.
                </p>
                <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                  <button
                    type="button"
                    onClick={() => setEtapa('seleccion')}
                    disabled={cargando}
                    className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold disabled:opacity-50"
                  >
                    Volver a horarios
                  </button>
                  <button
                    type="button"
                    onClick={() => void iniciarPago()}
                    disabled={cargando || monto <= 0}
                    className="rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {cargando ? 'Conectando con Flow...' : 'Pagar con tarjeta (Flow Sandbox)'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="mt-5 rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-semibold text-[#9F3030]">
            {error}
          </p>
        )}
      </section>
    </main>
  )
}
