'use client'

import { useEffect, useMemo, useState } from 'react'
import { Copy, ExternalLink, Users, X } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'

interface Ocupacion {
  bloque_id: string
  nivel: string
  asignatura: string
  horario: string
  profesor: string | null
  capacidad: number
  inscritos_previos: number
  confirmados: number
  en_curso: number
  disponibles: number
  classroom_url: string | null
}

interface AlumnoBloque {
  reserva_id: string
  estado: string
  estudiante_nombre: string | null
  estudiante_email: string | null
  apoderado_nombre: string | null
  apoderado_email: string | null
  apoderado_telefono: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseOcupacion(value: unknown): Ocupacion | null {
  if (
    !isRecord(value)
    || !isString(value.bloque_id)
    || !isString(value.nivel)
    || !isString(value.asignatura)
    || !isString(value.horario)
    || !isNullableString(value.profesor)
    || !isNumber(value.capacidad)
    || !isNumber(value.inscritos_previos)
    || !isNumber(value.confirmados)
    || !isNumber(value.en_curso)
    || !isNumber(value.disponibles)
    || !isNullableString(value.classroom_url)
  ) return null

  return {
    bloque_id: value.bloque_id,
    nivel: value.nivel,
    asignatura: value.asignatura,
    horario: value.horario,
    profesor: value.profesor,
    capacidad: value.capacidad,
    inscritos_previos: value.inscritos_previos,
    confirmados: value.confirmados,
    en_curso: value.en_curso,
    disponibles: value.disponibles,
    classroom_url: value.classroom_url,
  }
}

function parseAlumno(value: unknown): AlumnoBloque | null {
  if (
    !isRecord(value)
    || !isString(value.reserva_id)
    || !isString(value.estado)
    || !isNullableString(value.estudiante_nombre)
    || !isNullableString(value.estudiante_email)
    || !isNullableString(value.apoderado_nombre)
    || !isNullableString(value.apoderado_email)
    || !isNullableString(value.apoderado_telefono)
  ) return null

  return {
    reserva_id: value.reserva_id,
    estado: value.estado,
    estudiante_nombre: value.estudiante_nombre,
    estudiante_email: value.estudiante_email,
    apoderado_nombre: value.apoderado_nombre,
    apoderado_email: value.apoderado_email,
    apoderado_telefono: value.apoderado_telefono,
  }
}

function parseRows<T>(value: unknown, parser: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null
  const rows: T[] = []
  for (const item of value) {
    const parsed = parser(item)
    if (!parsed) return null
    rows.push(parsed)
  }
  return rows
}

function errorText(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === '42501') return 'Acceso solo para administración.'
  return error.message || fallback
}

function display(value: string | null): string {
  return value?.trim() || '—'
}

function inProgress(estado: string): boolean {
  return estado === 'activa' || estado === 'pago_pendiente' || estado === 'en_curso'
}

export default function OcupacionBloques() {
  const [rows, setRows] = useState<Ocupacion[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [savingBlockId, setSavingBlockId] = useState<string | null>(null)
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({})
  const [savedMessages, setSavedMessages] = useState<Record<string, string>>({})
  const [listBlock, setListBlock] = useState<Ocupacion | null>(null)
  const [students, setStudents] = useState<AlumnoBloque[]>([])
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [copyMessage, setCopyMessage] = useState('')
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const { data, error: rpcError } = await getSupabaseClient().rpc('admin_ocupacion_bloques')
        if (rpcError) {
          if (active) setError(errorText(rpcError, 'No se pudo cargar la ocupación de los bloques.'))
          return
        }
        const parsed = parseRows(data, parseOcupacion)
        if (!parsed) {
          if (active) setError('No se pudo interpretar la ocupación recibida.')
          return
        }
        if (active) {
          setRows(parsed)
          setUrls(Object.fromEntries(parsed.map((row) => [row.bloque_id, row.classroom_url ?? ''])))
        }
      } catch {
        if (active) setError('No se pudo cargar la ocupación de los bloques.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [refreshKey])

  useEffect(() => {
    if (!listBlock) return
    let active = true
    const loadStudents = async () => {
      setListLoading(true)
      setListError('')
      setStudents([])
      setCopyMessage('')
      try {
        const { data, error: rpcError } = await getSupabaseClient().rpc('admin_alumnos_por_bloque', {
          p_bloque_id: listBlock.bloque_id,
        })
        if (rpcError) {
          if (active) setListError(errorText(rpcError, 'No se pudo cargar la lista del curso.'))
          return
        }
        const parsed = parseRows(data, parseAlumno)
        if (!parsed) {
          if (active) setListError('No se pudo interpretar la lista del curso.')
          return
        }
        if (active) {
          setStudents(parsed.sort((a, b) => Number(inProgress(a.estado)) - Number(inProgress(b.estado))))
        }
      } catch {
        if (active) setListError('No se pudo cargar la lista del curso.')
      } finally {
        if (active) setListLoading(false)
      }
    }
    void loadStudents()
    return () => {
      active = false
    }
  }, [listBlock])

  useEffect(() => {
    if (!listBlock) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setListBlock(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [listBlock])

  const groupedRows = useMemo(() => {
    const groups = new Map<string, Ocupacion[]>()
    for (const row of rows) {
      const group = groups.get(row.nivel) ?? []
      group.push(row)
      groups.set(row.nivel, group)
    }
    return [...groups.entries()]
  }, [rows])

  const saveClassroomUrl = async (row: Ocupacion) => {
    const classroomUrl = (urls[row.bloque_id] ?? '').trim()
    if (
      classroomUrl
      && (
        !classroomUrl.startsWith('https://')
        || classroomUrl.length > 500
        || /\s/.test(classroomUrl)
        || (() => {
          try {
            return new URL(classroomUrl).protocol !== 'https:'
          } catch {
            return true
          }
        })()
      )
    ) {
      setSaveErrors((current) => ({
        ...current,
        [row.bloque_id]: 'El enlace debe comenzar con https:// y tener un máximo de 500 caracteres.',
      }))
      setSavedMessages((current) => ({ ...current, [row.bloque_id]: '' }))
      return
    }

    setSavingBlockId(row.bloque_id)
    setSaveErrors((current) => ({ ...current, [row.bloque_id]: '' }))
    setSavedMessages((current) => ({ ...current, [row.bloque_id]: '' }))
    try {
      const supabase = getSupabaseClient()
      const result = classroomUrl
        ? await supabase.from('enlaces_clase').upsert({
          bloque_ramo_id: row.bloque_id,
          classroom_url: classroomUrl,
          updated_at: new Date().toISOString(),
        })
        : await supabase
          .from('enlaces_clase')
          .delete()
          .eq('bloque_ramo_id', row.bloque_id)

      if (result.error) {
        setSaveErrors((current) => ({
          ...current,
          [row.bloque_id]: errorText(result.error, 'No se pudo guardar el enlace de Classroom.'),
        }))
        return
      }
      setSavedMessages((current) => ({
        ...current,
        [row.bloque_id]: classroomUrl ? 'Enlace guardado.' : 'Enlace eliminado.',
      }))
      setRefreshKey((key) => key + 1)
    } catch {
      setSaveErrors((current) => ({
        ...current,
        [row.bloque_id]: 'No se pudo guardar el enlace de Classroom.',
      }))
    } finally {
      setSavingBlockId(null)
    }
  }

  const copyStudentEmails = async () => {
    const emails = students
      .filter((student) => student.estado === 'confirmada')
      .map((student) => student.estudiante_email?.trim())
      .filter((email): email is string => Boolean(email))
    if (emails.length === 0) {
      setCopyMessage('No hay correos de alumnos para copiar.')
      return
    }

    setCopying(true)
    setCopyMessage('')
    try {
      await navigator.clipboard.writeText([...new Set(emails)].join('\n'))
      setCopyMessage('Correos de alumnos copiados.')
    } catch {
      setCopyMessage('No se pudieron copiar los correos.')
    } finally {
      setCopying(false)
    }
  }

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#1A2C42]">Ocupación real y links de Classroom</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            La ocupación se calcula con las matrículas reales. &apos;Inscritos&apos; del formulario de arriba es solo un ajuste manual que también descuenta cupos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((key) => key + 1)}
          disabled={loading || savingBlockId !== null}
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Actualizar
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
          Cargando ocupación…
        </p>
      ) : !error && rows.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
          No hay bloques para mostrar.
        </p>
      ) : !error ? (
        <div className="space-y-6">
          {groupedRows.map(([nivel, levelRows]) => (
            <section key={nivel} className="space-y-3">
              <h3 className="text-base font-bold text-[#1A2C42]">{nivel}</h3>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full min-w-[1100px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-3 py-3">Asignatura</th>
                      <th scope="col" className="px-3 py-3">Horario</th>
                      <th scope="col" className="px-3 py-3">Profesor</th>
                      <th scope="col" className="px-3 py-3 text-center">Capacidad</th>
                      <th scope="col" className="px-3 py-3 text-center">Matriculados</th>
                      <th scope="col" className="px-3 py-3 text-center">En curso</th>
                      <th scope="col" className="px-3 py-3 text-center">Disponibles</th>
                      <th scope="col" className="px-3 py-3">Classroom</th>
                      <th scope="col" className="px-3 py-3">Lista</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {levelRows.map((row) => (
                      <tr key={row.bloque_id} className="align-top">
                        <th scope="row" className="px-3 py-4 font-semibold text-[#1A2C42]">{row.asignatura}</th>
                        <td className="px-3 py-4">{row.horario}</td>
                        <td className="px-3 py-4">{display(row.profesor)}</td>
                        <td className="px-3 py-4 text-center tabular-nums">{row.capacidad}</td>
                        <td className="px-3 py-4 text-center tabular-nums">{row.confirmados}</td>
                        <td className="px-3 py-4 text-center tabular-nums">{row.en_curso}</td>
                        <td className={`px-3 py-4 text-center font-bold tabular-nums ${
                          row.disponibles === 0 ? 'text-red-700' : 'text-[#1A2C42]'
                        }`}>
                          {row.disponibles}
                        </td>
                        <td className="w-[330px] px-3 py-3">
                          <div className="flex min-w-[300px] gap-2">
                            <input
                              type="url"
                              value={urls[row.bloque_id] ?? ''}
                              onChange={(event) => {
                                setUrls((current) => ({ ...current, [row.bloque_id]: event.target.value }))
                                setSaveErrors((current) => ({ ...current, [row.bloque_id]: '' }))
                                setSavedMessages((current) => ({ ...current, [row.bloque_id]: '' }))
                              }}
                              maxLength={500}
                              placeholder="https://classroom.google.com/…"
                              aria-label={`Enlace de Classroom para ${row.asignatura}, ${nivel}`}
                              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-2 text-xs outline-none focus:border-[#5B9CD8]"
                            />
                            <button
                              type="button"
                              onClick={() => void saveClassroomUrl(row)}
                              disabled={savingBlockId !== null}
                              className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg bg-[#5B9CD8] px-3 py-2 text-xs font-bold text-white hover:bg-[#4B8ECB] disabled:opacity-50"
                            >
                              {savingBlockId === row.bloque_id ? 'Guardando…' : 'Guardar'}
                            </button>
                          </div>
                          {row.classroom_url && (
                            <a
                              href={row.classroom_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#4B8ECB] underline"
                            >
                              Abrir Classroom <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                          {saveErrors[row.bloque_id] && (
                            <p role="alert" className="mt-1 text-xs text-red-700">{saveErrors[row.bloque_id]}</p>
                          )}
                          {savedMessages[row.bloque_id] && (
                            <p role="status" className="mt-1 text-xs text-emerald-700">{savedMessages[row.bloque_id]}</p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => setListBlock(row)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
                          >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            Ver lista
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : null}

      {listBlock && (
        <div
          className="fixed inset-0 z-[60] flex justify-end bg-slate-950/45"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setListBlock(null)
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="course-list-title"
            className="flex h-full w-full max-w-2xl flex-col bg-[#EAF2F8] shadow-2xl"
          >
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
              <div>
                <h3 id="course-list-title" className="text-lg font-extrabold text-[#1A2C42]">Lista del curso</h3>
                <p className="mt-1 text-sm text-slate-600">{listBlock.nivel} · {listBlock.asignatura} · {listBlock.horario}</p>
              </div>
              <button
                type="button"
                onClick={() => setListBlock(null)}
                aria-label="Cerrar lista"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">{students.length} estudiantes y reservas</p>
                <button
                  type="button"
                  onClick={() => void copyStudentEmails()}
                  disabled={copying || listLoading || students.length === 0}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#5B9CD8] px-4 py-2 text-sm font-bold text-white hover:bg-[#4B8ECB] disabled:opacity-50"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {copying ? 'Copiando…' : 'Copiar correos de alumnos'}
                </button>
              </div>
              {copyMessage && (
                <p role="status" className="mb-3 text-sm text-slate-700">{copyMessage}</p>
              )}
              {listLoading ? (
                <p role="status" className="rounded-xl bg-white p-6 text-center text-sm text-slate-600">
                  Cargando lista…
                </p>
              ) : listError ? (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {listError}
                </p>
              ) : students.length === 0 ? (
                <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-600">
                  No hay alumnos ni reservas en este bloque.
                </p>
              ) : (
                <ul className="space-y-3">
                  {students.map((student) => (
                    <li key={student.reserva_id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-semibold text-[#1A2C42]">{display(student.estudiante_nombre)}</p>
                        {inProgress(student.estado) && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                            En proceso
                          </span>
                        )}
                      </div>
                      <p className="mt-2 break-all text-sm text-slate-700">{display(student.estudiante_email)}</p>
                      <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
                        <p>Apoderado: {display(student.apoderado_nombre)}</p>
                        <p className="mt-1 break-all">{display(student.apoderado_email)}</p>
                        <p className="mt-1">{display(student.apoderado_telefono)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}
    </section>
  )
}
