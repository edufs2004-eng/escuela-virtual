import type { Metadata } from 'next'
import { Suspense } from 'react'
import Encabezado from '@/components/sitio/Encabezado'
import PieDePagina from '@/components/sitio/PieDePagina'
import FormularioSoporte from '@/components/soporte/FormularioSoporte'
import { MOTIVOS_SOPORTE, type CodigoMotivoSoporte } from '@/config/soporte'
import { esUuid } from '@/lib/server/matricula-reservas'

export const metadata: Metadata = {
  title: 'Soporte | Colegio Virtual Esencia',
  description: 'Reporta un problema con tu matrícula o tu pago.',
}

interface SoportePageProps {
  searchParams: Promise<{
    motivo?: string | string[]
    pago?: string | string[]
  }>
}

function primerParametro(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

async function SoporteContenido({ searchParams }: SoportePageProps) {
  const params = await searchParams
  const motivo = primerParametro(params.motivo)
  const pago = primerParametro(params.pago)
  const motivoInicial = MOTIVOS_SOPORTE.some((item) => item.codigo === motivo)
    ? motivo as CodigoMotivoSoporte
    : undefined

  return (
    <FormularioSoporte
      {...(motivoInicial ? { motivoInicial } : {})}
      {...(esUuid(pago) ? { referencia: pago } : {})}
    />
  )
}

export default function SoportePage(props: SoportePageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#EAF2F8] font-sans text-[#1A2C42]">
      <Encabezado />
      <main className="flex-1">
        <section className="bg-gradient-to-b from-[#4B8ECB] to-[#1A2C42] px-4 py-16 text-center text-white sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl space-y-4">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Soporte</h1>
            <p className="text-lg text-blue-50">Reporta un problema con tu matrícula o tu pago.</p>
          </div>
        </section>

        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
          <Suspense
            fallback={
              <p role="status" className="rounded-2xl bg-white p-8 text-center">
                Preparando el formulario…
              </p>
            }
          >
            <SoporteContenido searchParams={props.searchParams} />
          </Suspense>
        </div>
      </main>
      <PieDePagina />
    </div>
  )
}
