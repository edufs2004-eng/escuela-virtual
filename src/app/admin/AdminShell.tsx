'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  CalendarDays,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Users,
} from 'lucide-react'
import { getSupabaseClient } from '@/lib/supabase'

const TABS = [
  { href: '/admin', label: 'Inicio', Icon: LayoutDashboard },
  { href: '/admin/ramos', label: 'Horarios y bloques', Icon: CalendarDays },
  { href: '/admin/alumnos', label: 'Alumnos', Icon: Users },
  { href: '/admin/pagos', label: 'Pagos', Icon: CreditCard },
  { href: '/admin/boletines', label: 'Boletines', Icon: FileText },
]

type AccessState = 'checking' | 'allowed' | 'redirecting'

export default function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [accessState, setAccessState] = useState<AccessState>('checking')
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  useEffect(() => {
    let cancelled = false

    const redirectToLogin = (signOut: boolean) => {
      const finish = async () => {
        if (signOut) {
          try {
            const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' })
            if (error) {
              console.error('No se pudo cerrar la sesión sin permisos de administrador:', {
                code: error.code,
              })
            }
          } catch (error) {
            console.error('Falló el cierre local de la sesión del panel:', {
              code: error instanceof Error ? error.name : 'desconocido',
            })
          }
        }
        if (!cancelled) {
          setAccessState('redirecting')
          router.replace('/login')
        }
      }

      void finish()
    }

    const verifyAdmin = async () => {
      try {
        const supabase = getSupabaseClient()
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) {
          console.error('No se pudo leer la sesión del panel:', { code: sessionError.name })
          redirectToLogin(false)
          return
        }
        if (!sessionData.session) {
          redirectToLogin(false)
          return
        }

        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData.user) {
          if (authError) {
            console.error('No se pudo verificar al usuario del panel:', { code: authError.name })
          }
          redirectToLogin(true)
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', authData.user.id)
          .maybeSingle()

        if (profileError) {
          console.error('No se pudo verificar el rol del panel:', { code: profileError.code })
          redirectToLogin(true)
          return
        }
        if (profile?.role !== 'admin') {
          redirectToLogin(true)
          return
        }

        if (!cancelled) setAccessState('allowed')
      } catch (error) {
        console.error('Error inesperado al verificar el acceso al panel:', {
          code: error instanceof Error ? error.name : 'desconocido',
        })
        redirectToLogin(true)
      }
    }

    void verifyAdmin()
    return () => {
      cancelled = true
    }
  }, [router])

  const handleLogout = async () => {
    setLoggingOut(true)
    setLogoutError('')
    try {
      const { error } = await getSupabaseClient().auth.signOut({ scope: 'local' })
      if (error) {
        console.error('No se pudo cerrar la sesión del panel:', { code: error.code })
        setLogoutError('No se pudo cerrar la sesión. Inténtalo nuevamente.')
        return
      }
      router.replace('/login')
    } catch (error) {
      console.error('Error al cerrar la sesión del panel:', {
        code: error instanceof Error ? error.name : 'desconocido',
      })
      setLogoutError('No se pudo cerrar la sesión. Inténtalo nuevamente.')
    } finally {
      setLoggingOut(false)
    }
  }

  if (accessState !== 'allowed') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#EAF2F8] px-4 text-sm text-slate-600">
        {accessState === 'checking' ? 'Verificando acceso…' : 'Redirigiendo al inicio de sesión…'}
      </main>
    )
  }

  return (
    <div className="min-h-screen bg-[#EAF2F8] text-[#1A2C42]">
      <header className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto max-w-screen-2xl px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Image
                src="/images/esencia-logo-panel.png"
                alt="Colegio Virtual Esencia"
                width={192}
                height={128}
                priority
                className="h-14 w-auto object-contain"
              />
              <h1 className="text-lg font-extrabold sm:text-xl">
                Panel de administración · Colegio Virtual Esencia
              </h1>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
            </button>
          </div>
          {logoutError && (
            <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {logoutError}
            </p>
          )}
          <nav
            aria-label="Secciones de administración"
            className="-mx-4 mt-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0"
          >
            <div className="flex w-max min-w-full gap-2">
              {TABS.map(({ href, label, Icon }) => {
                const active = pathname === href
                  || (href !== '/admin' && pathname.startsWith(`${href}/`))

                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#5B9CD8] text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </Link>
                )
              })}
            </div>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </div>
    </div>
  )
}
