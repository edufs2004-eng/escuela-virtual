'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookOpen, Clock3, LogOut, ShieldAlert } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'

interface ClassItem {
  nivel: string
  asignatura: string
  horario: string
  profesor: string | null
}

type AccessState = 'checking' | 'allowed' | 'forbidden' | 'error'

const DAY_ORDER: Record<string, number> = {
  lunes: 0,
  martes: 1,
  miercoles: 2,
  jueves: 3,
  viernes: 4,
  sabado: 5,
  domingo: 6,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseClassItems(value: unknown): ClassItem[] {
  if (!Array.isArray(value)) {
    throw new Error('La respuesta de mis_clases no es una lista.')
  }

  return value.map((item) => {
    if (
      !isRecord(item)
      || typeof item.nivel !== 'string'
      || typeof item.asignatura !== 'string'
      || typeof item.horario !== 'string'
      || (typeof item.profesor !== 'string' && item.profesor !== null)
    ) {
      throw new Error('La respuesta de mis_clases contiene una clase inválida.')
    }

    return {
      nivel: item.nivel,
      asignatura: item.asignatura,
      horario: item.horario,
      profesor: item.profesor,
    }
  })
}

function getTramoHorario(etiqueta: string) {
  const match = etiqueta.match(/^(.+?)\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/)
  if (!match) return null

  const horaInicio = Number(match[2])
  const minutoInicio = Number(match[3])
  const horaTermino = Number(match[4])
  const minutoTermino = Number(match[5])
  if ([horaInicio, horaTermino].some((hora) => hora > 23)
    || [minutoInicio, minutoTermino].some((minuto) => minuto > 59)) return null

  const inicio = horaInicio * 60 + minutoInicio
  const termino = horaTermino * 60 + minutoTermino
  if (termino <= inicio) return null

  const dia = match[1]
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es-CL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  return {
    dia: DAY_ORDER[dia] ?? Number.MAX_SAFE_INTEGER,
    inicio,
  }
}

function sortClasses(classes: ClassItem[]): ClassItem[] {
  return [...classes].sort((a, b) => {
    const tramoA = getTramoHorario(a.horario)
    const tramoB = getTramoHorario(b.horario)

    if (!tramoA || !tramoB) {
      return a.horario.localeCompare(b.horario, 'es-CL')
    }

    return tramoA.dia - tramoB.dia || tramoA.inicio - tramoB.inicio
  })
}

export default function AlumnoPage() {
  const router = useRouter()
  const [accessState, setAccessState] = useState<AccessState>('checking')
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [classesLoading, setClassesLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  useEffect(() => {
    let cancelled = false

    const verifyStudentAndLoadClasses = async () => {
      try {
        const supabase = getSupabaseClient()
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()

        if (sessionError) {
          console.error('No se pudo leer la sesión del alumno:', sessionError)
          router.replace('/login')
          return
        }

        if (!sessionData.session) {
          router.replace('/login')
          return
        }

        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData.user) {
          if (authError) {
            console.error('No se pudo verificar al usuario del portal del alumno:', authError)
          }
          router.replace('/login')
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', authData.user.id)
          .maybeSingle()

        if (profileError) {
          console.error('No se pudo verificar el perfil del alumno:', profileError)
          if (!cancelled) {
            setAccessState('error')
            setErrorMessage('No se pudo verificar tu perfil. Por seguridad, no se cargaron clases.')
          }
          return
        }

        if (profile?.role !== 'alumno') {
          if (!cancelled) setAccessState('forbidden')
          return
        }

        if (cancelled) return
        setAccessState('allowed')

        const { data, error } = await supabase.rpc('mis_clases')
        if (error) {
          console.error('No se pudieron cargar las clases del alumno:', error)
          if (!cancelled) {
            setErrorMessage('No se pudieron cargar tus clases. Intenta actualizar la página.')
          }
          return
        }

        const parsedClasses = sortClasses(parseClassItems(data))
        if (!cancelled) setClasses(parsedClasses)
      } catch (error) {
        console.error('Error inesperado al abrir el portal del alumno:', error)
        if (!cancelled) {
          setAccessState((current) => current === 'checking' ? 'error' : current)
          setErrorMessage('Ocurrió un error al cargar el portal. Intenta actualizar la página.')
        }
      } finally {
        if (!cancelled) setClassesLoading(false)
      }
    }

    void verifyStudentAndLoadClasses()

    return () => {
      cancelled = true
    }
  }, [router])

  const handleLogout = async () => {
    setLoggingOut(true)
    setLogoutError('')

    try {
      const { error } = await getSupabaseClient().auth.signOut()
      if (error) throw error
      router.replace('/login')
    } catch (error) {
      console.error('Error al cerrar sesión desde el portal del alumno:', error)
      setLogoutError('No se pudo cerrar la sesión. Inténtalo nuevamente.')
    } finally {
      setLoggingOut(false)
    }
  }

  const logoutButton = (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loggingOut}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
    </button>
  )

  if (accessState === 'checking') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#EAF2F8] px-4 text-sm text-slate-600">
        Verificando acceso…
      </main>
    )
  }

  if (accessState === 'forbidden' || accessState === 'error') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#EAF2F8] px-4 py-10 text-[#1A2C42]">
        <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-lg sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold">
            {accessState === 'forbidden' ? 'Acceso no disponible' : 'No se pudo verificar el acceso'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {accessState === 'forbidden'
              ? 'Esta cuenta no tiene acceso al portal del alumno.'
              : errorMessage}
          </p>
          {logoutError && <p role="alert" className="mt-4 text-sm text-red-700">{logoutError}</p>}
          <div className="mt-6">{logoutButton}</div>
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-8 text-[#1A2C42] sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#4B8ECB]">Portal del alumno</p>
            <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">Mis clases</h1>
            <p className="mt-2 text-sm text-slate-600">Consulta tus ramos y horarios asignados.</p>
          </div>
          {logoutButton}
        </header>

        {logoutError && (
          <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {logoutError}
          </p>
        )}

        {classesLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
            Cargando tus clases…
          </div>
        ) : errorMessage ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-700 shadow-sm">
            {errorMessage}
          </div>
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
            <BookOpen className="mx-auto h-9 w-9 text-[#4B8ECB]" aria-hidden="true" />
            <p className="mt-4 text-base font-semibold">Aún no tienes clases asignadas.</p>
          </div>
        ) : (
          <section aria-label="Clases asignadas" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {classes.map((classItem, index) => (
              <article
                key={`${classItem.asignatura}-${classItem.horario}-${index}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#5B9CD8]/10 text-[#4B8ECB]">
                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold">{classItem.asignatura}</h2>
                    <p className="mt-1 text-sm text-slate-600">{classItem.nivel}</p>
                  </div>
                </div>
                <div className="mt-5 flex items-start gap-2 text-sm text-slate-700">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-[#4B8ECB]" aria-hidden="true" />
                  <span>{classItem.horario}</span>
                </div>
                {classItem.profesor !== null && (
                  <p className="mt-3 text-sm text-slate-600">Profesor: {classItem.profesor}</p>
                )}
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  )
}
