import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { matriculaPruebasHabilitada } from '@/lib/server/matricula-pruebas'
import MatriculaPruebasClient from './MatriculaPruebasClient'

export const instant = false

export default async function MatriculaPruebasPage() {
  await connection()
  if (!matriculaPruebasHabilitada()) notFound()

  return <MatriculaPruebasClient />
}
