import type { Metadata } from 'next'
import Encabezado from '@/components/sitio/Encabezado'
import PieDePagina from '@/components/sitio/PieDePagina'
import TerminosCondiciones from '@/components/legal/TerminosCondiciones'

export const metadata: Metadata = {
  title: 'Términos y Condiciones | Colegio Virtual Esencia',
  description: 'Términos y Condiciones Generales de Inscripción y Servicios Educativos de Colegio Virtual Esencia (año académico 2027).',
}

export default function TerminosYCondicionesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#EAF2F8] font-sans text-[#1A2C42]">
      <Encabezado />

      <main className="flex-1">
        <section className="bg-gradient-to-b from-[#4B8ECB] to-[#1A2C42] px-4 py-14 text-center text-white sm:px-6 lg:px-8">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Términos y Condiciones</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-white/85 sm:text-base">
            Inscripción y servicios educativos · Año académico 2027
          </p>
        </section>

        <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
            <TerminosCondiciones />
          </article>
        </div>
      </main>

      <PieDePagina />
    </div>
  )
}
