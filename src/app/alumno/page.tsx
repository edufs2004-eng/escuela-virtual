'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { BookOpen, LogOut, ShieldAlert } from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'
import CalendarioSemanal, { type ClaseHorario } from './CalendarioSemanal'

type AccessState = 'checking' | 'allowed' | 'forbidden' | 'error'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function esHoraValida(value: unknown): value is string {
  return typeof value === 'string'
    && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function parseHorarios(value: unknown): ClaseHorario[] {
  if (!Array.isArray(value)) {
    throw new Error('La respuesta de mi_horario no es una lista.')
  }

  return value.map((item) => {
    if (
      !isRecord(item)
      || typeof item.bloque_id !== 'string'
      || typeof item.nivel !== 'string'
      || typeof item.asignatura !== 'string'
      || typeof item.horario !== 'string'
      || (item.dia_numero !== null
        && (typeof item.dia_numero !== 'number'
          || !Number.isInteger(item.dia_numero)
          || item.dia_numero < 1
          || item.dia_numero > 7))
      || (item.dia !== null && typeof item.dia !== 'string')
      || (item.hora_inicio !== null && !esHoraValida(item.hora_inicio))
      || (item.hora_fin !== null && !esHoraValida(item.hora_fin))
      || (item.dia_numero !== null
        && (!esHoraValida(item.hora_inicio) || !esHoraValida(item.hora_fin)))
      || (typeof item.profesor !== 'string' && item.profesor !== null)
      || (typeof item.classroom_url !== 'string' && item.classroom_url !== null)
    ) {
      throw new Error('La respuesta de mi_horario contiene una clase inválida.')
    }

    return {
      bloque_id: item.bloque_id,
      nivel: item.nivel,
      asignatura: item.asignatura,
      horario: item.horario,
      dia_numero: item.dia_numero,
      dia: item.dia,
      hora_inicio: item.hora_inicio,
      hora_fin: item.hora_fin,
      profesor: item.profesor,
      classroom_url: typeof item.classroom_url === 'string'
        ? item.classroom_url.trim() || null
        : null,
    }
  })
}

export default function AlumnoPage() {
  const router = useRouter()
  const [accessState, setAccessState] = useState<AccessState>('checking')
  const [classes, setClasses] = useState<ClaseHorario[]>([])
  const [studentName, setStudentName] = useState('Alumno')
  const [classesLoading, setClassesLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    const verifyStudentAndLoadClasses = async () => {
      setAccessState('checking')
      setClassesLoading(true)
      setErrorMessage('')
      setClasses([])
      setStudentName('Alumno')
      setLogoutError('')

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
          .select('role, full_name')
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
        setStudentName(
          typeof profile.full_name === 'string' && profile.full_name.trim()
            ? profile.full_name.trim()
            : 'Alumno',
        )
        setAccessState('allowed')

        const { data, error } = await supabase.rpc('mi_horario')
        if (error) {
          console.error('No se pudo cargar el horario del alumno:', error)
          if (!cancelled) {
            setErrorMessage('No se pudo cargar tu horario. Inténtalo nuevamente.')
          }
          return
        }

        const parsedClasses = parseHorarios(data)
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
  }, [loadAttempt, router])

  const retryLoading = () => setLoadAttempt((current) => current + 1)

  const niveles = Array.from(new Set(classes.map((clase) => clase.nivel.trim()).filter(Boolean)))
  const nivelLabel = niveles.length > 0 ? niveles.join(' · ') : 'Nivel aún no asignado'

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
          {accessState === 'error' && (
            <button
              type="button"
              onClick={retryLoading}
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
            >
              Reintentar
            </button>
          )}
          {logoutError && <p role="alert" className="mt-4 text-sm text-red-700">{logoutError}</p>}
          <div className="mt-6">{logoutButton}</div>
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#EAF2F8] px-4 py-8 text-[#1A2C42] sm:px-6 sm:py-12">
      <div className="mx-auto max-w-screen-2xl">
        <header className="mb-8 flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-center gap-4">
            <Image
              src="/images/esencia-logo-panel.png"
              alt="Colegio Virtual Esencia"
              width={192}
              height={128}
              priority
              className="h-14 w-auto shrink-0 object-contain"
            />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#4B8ECB]">Portal del alumno</p>
              <h1 className="mt-2 break-words text-3xl font-extrabold sm:text-4xl">Hola, {studentName}</h1>
              <p className="mt-2 text-sm font-semibold text-slate-700">Nivel: {nivelLabel}</p>
              <p className="mt-2 text-sm text-slate-600">Mis clases y horarios asignados.</p>
            </div>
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
            <p>{errorMessage}</p>
            <button
              type="button"
              onClick={retryLoading}
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
            >
              Reintentar
            </button>
          </div>
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
            <BookOpen className="mx-auto h-9 w-9 text-[#4B8ECB]" aria-hidden="true" />
            <p className="mt-4 text-base font-semibold">Aún no tienes clases asignadas.</p>
          </div>
        ) : (
          <CalendarioSemanal clases={classes} />
        )}
      </div>
    </main>
  )
}
