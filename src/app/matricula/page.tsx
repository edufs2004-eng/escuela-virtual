import type { Metadata } from 'next'
import MatriculaClient from './MatriculaClient'

export const metadata: Metadata = {
  title: 'Matrícula | Colegio Virtual Esencia',
  description: 'Matrícula en línea de Colegio Virtual Esencia: curso, horarios, ficha, documentos y pago.',
}

export default function MatriculaPage() {
  return <MatriculaClient />
}
