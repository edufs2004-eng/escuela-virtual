import type { Metadata } from 'next'
import { Suspense } from 'react'
import { esUuid } from '@/lib/server/matricula-reservas'
import ResultadoPagoClient from './ResultadoPagoClient'

export const metadata: Metadata = {
  title: 'Resultado del pago | Escuela Virtual Escencia',
  description: 'Consulta el estado del pago de matrícula.',
}

interface ResultadoPagoPageProps {
  searchParams: Promise<{ pago?: string | string[] }>
}

async function ResultadoPagoContenido({ searchParams }: ResultadoPagoPageProps) {
  const params = await searchParams
  const pago = Array.isArray(params.pago) ? params.pago[0] : params.pago

  return <ResultadoPagoClient pagoId={esUuid(pago) ? pago : null} />
}

export default function ResultadoPagoPage(props: ResultadoPagoPageProps) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#EAF2F8] px-4 py-10 text-[#1A2C42]">
          <p role="status" className="mx-auto mt-12 max-w-2xl rounded-2xl bg-white p-8 text-center">
            Preparando la consulta del pago…
          </p>
        </main>
      }
    >
      <ResultadoPagoContenido searchParams={props.searchParams} />
    </Suspense>
  )
}
