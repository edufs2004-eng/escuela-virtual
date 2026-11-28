import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firmar } from './flow.ts'

test('firma parámetros ordenados sin codificar y excluye s', () => {
  const previousConfig = {
    FLOW_API_URL: process.env.FLOW_API_URL,
    FLOW_API_KEY: process.env.FLOW_API_KEY,
    FLOW_SECRET_KEY: process.env.FLOW_SECRET_KEY,
  }
  process.env.FLOW_API_URL = 'https://sandbox.flow.cl/api'
  process.env.FLOW_API_KEY = 'api-key-fijo'
  process.env.FLOW_SECRET_KEY = 'secreto-fijo'

  try {
    assert.equal(
      firmar({ b: 'dos', s: 'ignorada', a: 'uno' }),
      '117c5235081ecac4a3313861205bb09fc37f6c61973e4da81381ae41645b2c7f',
    )
  } finally {
    for (const [name, value] of Object.entries(previousConfig)) {
      if (value === undefined) {
        delete process.env[name]
      } else {
        process.env[name] = value
      }
    }
  }
})
