import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { bancoVazio } from './base'

const lf = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
it('o arquivo de instalação tem todas as migrações e roda inteiro, de uma vez', async () => {
  const t = lf('supabase/instalar.sql'); let de = 0
  for (const m of readdirSync('supabase/migrations').sort()) { const i = t.indexOf(lf('supabase/migrations/' + m).trim(), de); expect(i, m).toBeGreaterThanOrEqual(de); de = i }
  const db = await bancoVazio(); await db.exec(t)
  expect((await db.query<any>(`select count(*)::int n from auditoria.registro where origem = 'instalação'`)).rows[0].n).toBeGreaterThan(20)
}, 60000)
