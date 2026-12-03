import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  edadAlCorte,
  evaluarEdad,
  gradoDesdeNivel,
  nivelesSugeridos,
  ordenarNiveles,
  rangoEdad,
} from './reglas-matricula.ts'

const NIVELES = [
  '1.º Básico', '2.º Básico', '3.º Básico', '4.º Básico', '5.º Básico', '6.º Básico',
  '7.º Básico', '8.º Básico', '1.º Medio', '2.º Medio', '3.º Medio', '4.º Medio',
]
const HOY = new Date(2026, 11, 3)

test('reconoce los nombres de curso', () => {
  NIVELES.forEach((nivel, indice) => assert.equal(gradoDesdeNivel(nivel), indice + 1, nivel))
  assert.equal(gradoDesdeNivel('1° básico'), 1)
  assert.equal(gradoDesdeNivel('1ro basico'), 1)
  assert.equal(gradoDesdeNivel('Primero Básico'), 1)
  assert.equal(gradoDesdeNivel('IV Medio'), 12)
  assert.equal(gradoDesdeNivel('iii medio'), 11)
  assert.equal(gradoDesdeNivel('I Medio'), 9)
  assert.equal(gradoDesdeNivel('4 medio'), 12)
  assert.equal(gradoDesdeNivel('cuarto medio'), 12)
  assert.equal(gradoDesdeNivel('1.º Medio prueba'), 9)
  assert.equal(gradoDesdeNivel('Prueba'), null)
  assert.equal(gradoDesdeNivel('9.º Básico'), null)
  assert.equal(gradoDesdeNivel('5.º Medio'), null)
})

test('tabla de edades permitidas al 31 de marzo', () => {
  const esperado = [
    [6, 7], [6, 8], [7, 9], [8, 10], [9, 11], [10, 12],
    [11, 13], [12, 14], [13, 15], [14, 16], [15, 17], [16, 17],
  ]
  esperado.forEach(([minima, maxima], indice) => {
    const rango = rangoEdad(indice + 1)
    assert.deepEqual([rango.minima, rango.maxima], [minima, maxima], NIVELES[indice])
  })
})

test('edad cumplida al 31 de marzo de 2027', () => {
  assert.equal(edadAlCorte('2012-08-14', 2027, HOY), 14)
  assert.equal(edadAlCorte('2009-03-31', 2027, HOY), 18)
  assert.equal(edadAlCorte('2009-04-01', 2027, HOY), 17)
  assert.equal(edadAlCorte('2012-02-30', 2027, HOY), null)
  assert.equal(edadAlCorte('14-08-2012', 2027, HOY), null)
  assert.equal(edadAlCorte('2027-01-01', 2027, HOY), null)
  assert.equal(edadAlCorte('1900-01-01', 2027, HOY), null)
})

test('casos de la regla', () => {
  assert.equal(evaluarEdad('1.º Medio', '2012-08-14', 2027, HOY).estado, 'ok')

  const quinceEnPrimero = evaluarEdad('1.º Básico', '2011-06-01', 2027, HOY)
  assert.equal(quinceEnPrimero.estado, 'no_corresponde')
  assert.equal(quinceEnPrimero.edad, 15)
  assert.deepEqual(nivelesSugeridos(15, NIVELES), ['1.º Medio', '2.º Medio', '3.º Medio'])

  assert.equal(evaluarEdad('4.º Medio', '2008-09-15', 2027, HOY).estado, 'mayor_de_edad')
  assert.equal(evaluarEdad('4.º Medio', '2009-03-31', 2027, HOY).estado, 'mayor_de_edad')
  assert.equal(evaluarEdad('4.º Medio', '2009-04-01', 2027, HOY).estado, 'ok')
  assert.equal(evaluarEdad('1.º Básico', '2021-03-31', 2027, HOY).estado, 'ok')
  assert.equal(evaluarEdad('1.º Básico', '2021-04-01', 2027, HOY).estado, 'muy_pequeno')
  assert.equal(evaluarEdad('1.º Básico', '2019-03-31', 2027, HOY).estado, 'no_corresponde')
  assert.equal(evaluarEdad('1.º Básico', '2012-02-30', 2027, HOY).estado, 'fecha_invalida')
  assert.equal(evaluarEdad('Prueba', '2012-08-14', 2027, HOY).estado, 'nivel_sin_regla')
  assert.equal(evaluarEdad('2.º Medio', '1996-05-10', 2027, HOY).estado, 'mayor_de_edad')
})

test('ordena los cursos de 1.º Básico a 4.º Medio', () => {
  assert.deepEqual(ordenarNiveles(['8.º Básico', '1.º Medio', 'Prueba', '2.º Básico']), [
    '2.º Básico', '8.º Básico', '1.º Medio', 'Prueba',
  ])
})
