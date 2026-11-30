import type { Metadata } from 'next'
import { Suspense } from 'react'
import ActivarCuentaClient from './ActivarCuentaClient'

export const metadata: Metadata = {
  title: 'Crear contraseña | Escuela Virtual Esencia',
  description: 'Activa la cuenta del estudiante.',
}

export default function ActivarCuentaPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#EAF2F8] px-4 text-[#1A2C42]">
          <p role="status" className="rounded-2xl bg-white p-8 text-center">
            Cargando activación de la cuenta…
          </p>
        </main>
      }
    >
      <ActivarCuentaClient />
    </Suspense>
  )
}
