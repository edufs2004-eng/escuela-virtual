'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getSupabaseClient } from '@/lib/supabase'

interface AdminResumen {
  generado_en: string
  alumnos_matriculados: number
  reservas_en_curso: number
  cuentas_con_contrasena: number
  cuentas_sin_contrasena: number
  sin_datos_bancarios: number
  pagos_confirmados: number
  pagos_en_revision: number
  dinero_ingresado_clp: number
  dinero_devuelto_clp: number
  aranceles_por_cobrar_clp: number
  aranceles_contado: number
  aranceles_cuotas: number
  perfiles: {
    admin: number
    docente: number
    alumno: number
  }
  por_nivel: {
    nivel: string
    alumnos: number
    en_curso: number
    capacidad: number
    cupos_disponibles: number
    ingresado_clp: number
  }[]
  ingresos_por_dia: {
    fecha: string
    pagos: number
    monto_clp: number
  }[]
  ultimas_matriculas: {
    reserva_id: string
    nivel: string
    estudiante_nombre: string | null
    fecha: string
  }[]
}

const FORMATO_CLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
})

const ZONA_HORARIA = 'America/Santiago'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function esNumero(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseAdminResumen(value: unknown): AdminResumen | null {
  if (!isRecord(value) || typeof value.generado_en !== 'string') return null

  if (
    !esNumero(value.alumnos_matriculados)
    || !esNumero(value.reservas_en_curso)
    || !esNumero(value.cuentas_con_contrasena)
    || !esNumero(value.cuentas_sin_contrasena)
    || !esNumero(value.sin_datos_bancarios)
    || !esNumero(value.pagos_confirmados)
    || !esNumero(value.pagos_en_revision)
    || !esNumero(value.dinero_ingresado_clp)
    || !esNumero(value.dinero_devuelto_clp)
    || !esNumero(value.aranceles_por_cobrar_clp)
    || !esNumero(value.aranceles_contado)
    || !esNumero(value.aranceles_cuotas)
  ) return null

  const perfiles = value.perfiles
  if (
    !isRecord(perfiles)
    || !esNumero(perfiles.admin)
    || !esNumero(perfiles.docente)
    || !esNumero(perfiles.alumno)
    || !Array.isArray(value.por_nivel)
    || !Array.isArray(value.ingresos_por_dia)
    || !Array.isArray(value.ultimas_matriculas)
  ) {
    return null
  }

  const porNivel: AdminResumen['por_nivel'] = []
  for (const item of value.por_nivel) {
    if (
      !isRecord(item)
      || typeof item.nivel !== 'string'
      || !esNumero(item.alumnos)
      || !esNumero(item.en_curso)
      || !esNumero(item.capacidad)
      || !esNumero(item.cupos_disponibles)
      || !esNumero(item.ingresado_clp)
    ) {
      return null
    }
    porNivel.push({
      nivel: item.nivel,
      alumnos: item.alumnos,
      en_curso: item.en_curso,
      capacidad: item.capacidad,
      cupos_disponibles: item.cupos_disponibles,
      ingresado_clp: item.ingresado_clp,
    })
  }

  const ingresosPorDia: AdminResumen['ingresos_por_dia'] = []
  for (const item of value.ingresos_por_dia) {
    if (
      !isRecord(item)
      || typeof item.fecha !== 'string'
      || !esNumero(item.pagos)
      || !esNumero(item.monto_clp)
    ) {
      return null
    }
    ingresosPorDia.push({
      fecha: item.fecha,
      pagos: item.pagos,
      monto_clp: item.monto_clp,
    })
  }

  const ultimasMatriculas: AdminResumen['ultimas_matriculas'] = []
  for (const item of value.ultimas_matriculas) {
    if (
      !isRecord(item)
      || typeof item.reserva_id !== 'string'
      || typeof item.nivel !== 'string'
      || (typeof item.estudiante_nombre !== 'string' && item.estudiante_nombre !== null)
      || typeof item.fecha !== 'string'
    ) {
      return null
    }
    ultimasMatriculas.push({
      reserva_id: item.reserva_id,
      nivel: item.nivel,
      estudiante_nombre: item.estudiante_nombre,
      fecha: item.fecha,
    })
  }

  return {
    generado_en: value.generado_en,
    alumnos_matriculados: value.alumnos_matriculados,
    reservas_en_curso: value.reservas_en_curso,
    cuentas_con_contrasena: value.cuentas_con_contrasena,
    cuentas_sin_contrasena: value.cuentas_sin_contrasena,
    sin_datos_bancarios: value.sin_datos_bancarios,
    pagos_confirmados: value.pagos_confirmados,
    pagos_en_revision: value.pagos_en_revision,
    dinero_ingresado_clp: value.dinero_ingresado_clp,
    dinero_devuelto_clp: value.dinero_devuelto_clp,
    aranceles_por_cobrar_clp: value.aranceles_por_cobrar_clp,
    aranceles_contado: value.aranceles_contado,
    aranceles_cuotas: value.aranceles_cuotas,
    perfiles: {
      admin: perfiles.admin,
      docente: perfiles.docente,
      alumno: perfiles.alumno,
    },
    por_nivel: porNivel,
    ingresos_por_dia: ingresosPorDia,
    ultimas_matriculas: ultimasMatriculas,
  }
}

function fechaParaMostrar(value: string): Date {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T12:00:00Z`
    : value
  return new Date(normalized)
}

function formatearFecha(value: string): string {
  const date = fechaParaMostrar(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('es-CL', { timeZone: ZONA_HORARIA })
}

function formatearFechaGrafico(value: string): string {
  const date = fechaParaMostrar(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('es-CL', {
    timeZone: ZONA_HORARIA,
    day: '2-digit',
    month: 'short',
  })
}

function MetricCard({
  label,
  value,
  note,
  alert,
  children,
}: {
  label: string
  value: string
  note?: string
  alert?: boolean
  children?: React.ReactNode
}) {
  return (
    <article className={`rounded-2xl border bg-white p-5 shadow-sm ${
      alert ? 'border-red-300 bg-red-50' : 'border-slate-200'
    }`}>
      <h2 className="text-sm font-semibold text-slate-600">{label}</h2>
      <p className={`mt-2 text-2xl font-extrabold tabular-nums ${
        alert ? 'text-red-700' : 'text-[#1A2C42]'
      }`}>
        {value}
      </p>
      {note && <p className="mt-2 text-xs leading-5 text-slate-500">{note}</p>}
      {children}
    </article>
  )
}

export default function AdminHomePage() {
  const [resumen, setResumen] = useState<AdminResumen | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    const cargarResumen = async () => {
      setLoading(true)
      setErrorMessage('')
      setCanRetry(false)
      try {
        const { data, error } = await getSupabaseClient().rpc('admin_resumen')
        if (error) {
          console.error('Falló la carga de admin_resumen:', { code: error.code })
          if (!cancelled) {
            setErrorMessage(error.code === '42501'
              ? 'Acceso solo para administración.'
              : 'No se pudo cargar el resumen.')
            setCanRetry(error.code !== '42501')
          }
          return
        }

        const parsed = parseAdminResumen(data)
        if (!parsed) {
          console.error('admin_resumen devolvió un formato inválido.')
          if (!cancelled) {
            setErrorMessage('No se pudo cargar el resumen.')
            setCanRetry(true)
          }
          return
        }

        if (!cancelled) setResumen(parsed)
      } catch (error) {
        console.error('Error inesperado al cargar admin_resumen:', {
          code: error instanceof Error ? error.name : 'desconocido',
        })
        if (!cancelled) {
          setErrorMessage('No se pudo cargar el resumen.')
          setCanRetry(true)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void cargarResumen()
    return () => {
      cancelled = true
    }
  }, [loadAttempt])

  if (loading && !resumen) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
        Cargando resumen…
      </section>
    )
  }

  if (!resumen) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p role="alert" className="text-sm font-semibold text-slate-700">
          {errorMessage || 'No se pudo cargar el resumen.'}
        </p>
        {canRetry && (
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
          >
            Reintentar
          </button>
        )}
      </section>
    )
  }

  const maxIngresos = Math.max(
    0,
    ...resumen.ingresos_por_dia.map((item) => item.monto_clp),
  )

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[#4B8ECB]">Resumen general</p>
          <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Inicio</h1>
          <p className="mt-2 text-sm text-slate-600">
            Actualizado: {formatearFecha(resumen.generado_en)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          disabled={loading}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Actualizando…' : 'Actualizar'}
        </button>
      </header>

      {errorMessage && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <p>{errorMessage}</p>
          {canRetry && (
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      <section aria-label="Indicadores principales" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Alumnos matriculados" value={resumen.alumnos_matriculados.toLocaleString('es-CL')} />
        <MetricCard
          label="Dinero ingresado"
          value={FORMATO_CLP.format(resumen.dinero_ingresado_clp)}
          note="monto bruto, antes de la comisión de Flow"
        />
        <MetricCard
          label="Pagos en revisión"
          value={resumen.pagos_en_revision.toLocaleString('es-CL')}
          alert={resumen.pagos_en_revision > 0}
        >
          <Link href="/admin/pagos" className="mt-3 inline-flex text-sm font-semibold text-[#4B8ECB] underline">
            Ver pagos
          </Link>
        </MetricCard>
        <MetricCard label="Reservas en curso" value={resumen.reservas_en_curso.toLocaleString('es-CL')} />
        <MetricCard label="Sin contraseña" value={resumen.cuentas_sin_contrasena.toLocaleString('es-CL')} />
        <MetricCard label="Sin datos bancarios" value={resumen.sin_datos_bancarios.toLocaleString('es-CL')} />
        <MetricCard
          label="Aranceles por cobrar"
          value={FORMATO_CLP.format(resumen.aranceles_por_cobrar_clp)}
          note={`contado: ${resumen.aranceles_contado.toLocaleString('es-CL')} · cuotas: ${resumen.aranceles_cuotas.toLocaleString('es-CL')}`}
        >
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Antes de descuentos por hermano. Detalle en{' '}
            <Link href="/admin/pagos" className="font-semibold text-[#4B8ECB] underline">
              Pagos → Aranceles por cobrar
            </Link>.
          </p>
        </MetricCard>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold">Alumnos por curso</h2>
        {resumen.por_nivel.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No hay cursos para mostrar.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-3 py-3">Nivel</th>
                  <th scope="col" className="px-3 py-3">Matriculados</th>
                  <th scope="col" className="px-3 py-3">En curso</th>
                  <th scope="col" className="px-3 py-3">Capacidad</th>
                  <th scope="col" className="px-3 py-3">Cupos disponibles</th>
                  <th scope="col" className="px-3 py-3">Ingresado</th>
                </tr>
              </thead>
              <tbody>
                {resumen.por_nivel.map((curso) => (
                  <tr key={curso.nivel} className="border-b border-slate-100 last:border-0">
                    <th scope="row" className="px-3 py-3 font-semibold">{curso.nivel}</th>
                    <td className="px-3 py-3 tabular-nums">{curso.alumnos.toLocaleString('es-CL')}</td>
                    <td className="px-3 py-3 tabular-nums">{curso.en_curso.toLocaleString('es-CL')}</td>
                    <td className="px-3 py-3">
                      {curso.capacidad === 0
                        ? <span className="text-xs font-semibold text-slate-500">Sin bloques completos</span>
                        : curso.capacidad.toLocaleString('es-CL')}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{curso.cupos_disponibles.toLocaleString('es-CL')}</td>
                    <td className="px-3 py-3 font-semibold tabular-nums">
                      {FORMATO_CLP.format(curso.ingresado_clp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold">Ingresos por día</h2>
        {resumen.ingresos_por_dia.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No hay ingresos en el período.</p>
        ) : (
          <div
            aria-label="Gráfico de ingresos diarios"
            className="mt-5 flex h-48 items-end gap-2 overflow-x-auto border-b border-slate-200 px-2"
          >
            {resumen.ingresos_por_dia.map((item) => {
              const height = maxIngresos > 0
                ? Math.max(3, (item.monto_clp / maxIngresos) * 100)
                : 0
              const title = `${formatearFecha(item.fecha)} · ${FORMATO_CLP.format(item.monto_clp)}`

              return (
                <div
                  key={item.fecha}
                  title={title}
                  aria-label={`${formatearFechaGrafico(item.fecha)}: ${FORMATO_CLP.format(item.monto_clp)}, ${item.pagos} pagos`}
                  className="flex h-full min-w-10 flex-1 flex-col items-center justify-end gap-2"
                >
                  <div
                    className="w-6 rounded-t-md bg-[#5B9CD8] transition-colors hover:bg-[#4B8ECB]"
                    style={{ height: `${height}%` }}
                  />
                  <span className="pb-2 text-[10px] text-slate-500">
                    {formatearFechaGrafico(item.fecha)}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Últimas matrículas</h2>
          {resumen.ultimas_matriculas.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No hay matrículas para mostrar.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {resumen.ultimas_matriculas.map((matricula) => (
                <li key={matricula.reserva_id} className="py-3 first:pt-1 last:pb-0">
                  <Link
                    href={`/admin/alumnos?reserva=${encodeURIComponent(matricula.reserva_id)}`}
                    className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4B8ECB]"
                  >
                    <span className="block font-semibold text-[#1A2C42]">
                      {matricula.estudiante_nombre || 'Nombre no disponible'}
                    </span>
                    <span className="mt-1 block text-xs text-slate-600">
                      {matricula.nivel} · {formatearFecha(matricula.fecha)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-bold">Cuentas por rol</h2>
          <dl className="mt-3 divide-y divide-slate-100">
            <div className="flex items-center justify-between py-3">
              <dt className="text-sm text-slate-600">admin</dt>
              <dd className="font-bold tabular-nums">{resumen.perfiles.admin.toLocaleString('es-CL')}</dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-sm text-slate-600">docente</dt>
              <dd className="font-bold tabular-nums">{resumen.perfiles.docente.toLocaleString('es-CL')}</dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-sm text-slate-600">alumno</dt>
              <dd className="font-bold tabular-nums">{resumen.perfiles.alumno.toLocaleString('es-CL')}</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  )
}
