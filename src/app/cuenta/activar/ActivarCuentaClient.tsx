'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { getSupabaseClient } from '@/lib/supabase'

const INVALID_LINK_MESSAGE = 'El enlace ya no es válido o ya se usó. Pide uno nuevo al colegio.'

export default function ActivarCuentaClient() {
  const searchParams = useSearchParams()
  const tokenHash = searchParams.get('token_hash') ?? ''
  const type = searchParams.get('type') ?? ''
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [studentEmail, setStudentEmail] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [signOutWarning, setSignOutWarning] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    if (password.length < 8) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (password !== passwordConfirmation) {
      setErrorMessage('Las contraseñas no coinciden.')
      return
    }
    if (!tokenHash || type !== 'recovery') {
      setErrorMessage(INVALID_LINK_MESSAGE)
      return
    }

    setLoading(true)
    try {
      const supabase = getSupabaseClient()
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        setErrorMessage('No se pudo verificar la sesión. Intenta nuevamente.')
        return
      }

      let session = sessionData.session
      if (!session) {
        const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery',
        })
        if (verifyError || !verified.session) {
          setErrorMessage(INVALID_LINK_MESSAGE)
          return
        }
        session = verified.session
      }

      const sessionEmail = session.user.email
      if (!sessionEmail) {
        setErrorMessage('No se pudo identificar el correo de la cuenta del estudiante.')
        return
      }

      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        setErrorMessage('No se pudo actualizar la contraseña. Intenta nuevamente.')
        return
      }

      const { error: signOutError } = await supabase.auth.signOut()
      setStudentEmail(sessionEmail)
      setSignOutWarning(Boolean(signOutError))
    } catch {
      setErrorMessage('No pudimos conectar con el servicio de cuentas. Intenta nuevamente.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EAF2F8] px-4 py-10 text-[#1A2C42]">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        {studentEmail ? (
          <div className="space-y-5 text-center">
            <h1 className="text-2xl font-extrabold">Contraseña creada</h1>
            <p role="status" className="text-sm leading-6">
              Listo. Inicia sesión con el correo del estudiante: <strong>{studentEmail}</strong> y la contraseña que acabas de crear.
            </p>
            {signOutWarning && (
              <p role="alert" className="rounded-xl border border-[#F5D372]/70 bg-[#F5D372]/20 p-4 text-sm">
                La contraseña se actualizó, pero no pudimos cerrar la sesión automáticamente.
              </p>
            )}
            <Link
              href="/login"
              className="inline-flex w-full justify-center rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB]"
            >
              Ir a iniciar sesión
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-center text-2xl font-extrabold">
              Crea la contraseña de la cuenta del estudiante
            </h1>
            <p className="mt-3 text-center text-sm leading-6 text-[var(--brand-subtext)]">
              El correo del estudiante será su usuario para iniciar sesión.
            </p>

            {errorMessage && (
              <>
                <p role="alert" className="mt-6 rounded-xl border border-[#E96A6A]/30 bg-[#E96A6A]/10 p-4 text-sm font-medium text-[#9F3030]">
                  {errorMessage}
                </p>
                {errorMessage === INVALID_LINK_MESSAGE && (
                  <Link href="/soporte?motivo=contrasena" className="mt-3 inline-block text-sm font-semibold text-[#1F5683] underline">
                    Pedir ayuda para crear la contraseña
                  </Link>
                )}
              </>
            )}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">
                  Nueva contraseña
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FBFD] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B9CD8] disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="password-confirmation" className="mb-1.5 block text-sm font-semibold">
                  Repite la contraseña
                </label>
                <input
                  id="password-confirmation"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FBFD] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#5B9CD8] disabled:opacity-60"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#5B9CD8] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#4B8ECB] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? 'Guardando contraseña…' : 'Crear contraseña'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  )
}
