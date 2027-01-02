import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it, vi } from 'vitest'
import { novoBanco } from './base'

let db: PGlite
const um = async <T = any>(q: string): Promise<T> => (await db.query<any>(q)).rows[0]
const avisos = async () => (await db.query<any>(`select email, titulo, corpo from avisos where chave like 'copia:%' order by email`)).rows
beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into motoristas (id,nome) values ('00000000-0000-0000-0000-000000000011','A');
    insert into acessos (email,papel,motorista_id,ativo) values ('a@x.com','admin',null,true),('b@x.com','admin',null,true),('saiu@x.com','admin',null,false),('at@x.com','atendimento',null,true),('m@x.com','motorista','00000000-0000-0000-0000-000000000011',true)`)
}, 60000)

it('vigia da cópia: só avisa depois da primeira cópia e de 48 horas sem outra, uma vez por dia', async () => {
  const vigia = () => db.exec('select privado.vigiar_copia()')
  await vigia(); expect(await avisos()).toEqual([])
  await db.exec('select privado.copia_feita()'); await vigia(); expect(await avisos()).toEqual([])
  await db.exec(`update privado.copia set feita_em = now() - interval '47 hours'`); await vigia(); expect(await avisos()).toEqual([])
  await db.exec(`update privado.copia set feita_em = now() - interval '49 hours'`); await vigia(); await vigia()
  const x = await avisos(); expect(x.map(a => a.email)).toEqual(['a@x.com', 'b@x.com']); expect(x[0]).toMatchObject({ titulo: 'Cópia de segurança parada', corpo: expect.stringMatching(/^A última cópia completa foi em \d\d\/\d\d às \d\d:\d\d\. Veja o motivo no GitHub, em Actions\.$/) })
})
it('o segredo só confere pelo servidor, e o app não alcança nada da cópia', async () => {
  const { segredo } = await um(`select segredo from privado.copia`); expect(segredo).toHaveLength(64)
  const como = async (papel: string, q: string) => { await db.exec(`begin; set local role ${papel}`); try { return (await db.query<any>(q)).rows[0] } finally { await db.exec('rollback') } }
  expect(await como('service_role', `select copia_confere('${segredo}') r`)).toEqual({ r: true }); expect(await como('service_role', `select copia_confere('') r`)).toEqual({ r: false })
  for (const p of ['anon', 'authenticated', 'copia']) await expect(como(p, `select copia_confere('x')`), p).rejects.toThrow(/permission denied/)
  for (const p of ['anon', 'authenticated']) for (const q of ['select * from privado.copia', 'select privado.copia_feita()', 'select privado.vigiar_copia()']) await expect(como(p, q), p + q).rejects.toThrow(/permission denied/)
  await expect(como('copia', `update caminhoes set km_atual = 1`)).rejects.toThrow(/permission denied/)
})
it('a função copia só dá endereço de leitura, e só com o segredo', async () => {
  let atende!: (r: Request) => Promise<Response>; const assinar = vi.fn(async (n: string[], _s: number) => ({ data: n.map(x => x === 'sumiu' ? { error: 'x', signedUrl: '' } : { error: null, signedUrl: 'https://x/' + x }), error: null }))
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: async (_: string, a: any) => ({ data: a.p_segredo === 'certo', error: null }), storage: { from: () => ({ createSignedUrls: assinar }) } }) }))
  vi.stubGlobal('Deno', { env: { get: () => 'x' }, serve: (f: typeof atende) => { atende = f } }); await import('../servidor/funcao-copia')
  const pede = async (corpo: unknown, segredo = 'certo') => { const r = await atende(new Request('https://x', { method: 'POST', headers: { 'x-segredo': segredo }, body: JSON.stringify(corpo) })); return [r.status, await r.json()] }
  expect((await pede({ balde: 'notas', nomes: ['a'] }, 'errado'))[0]).toBe(401); expect(assinar).not.toHaveBeenCalled()
  for (const c of [{}, { balde: 'notas', nomes: [] }, { balde: 'notas', nomes: [1] }, { balde: 'notas', nomes: Array(101).fill('a') }]) expect((await pede(c))[0]).toBe(400)
  expect(await pede({ balde: 'notas', nomes: ['a', 'sumiu', 'b'] })).toEqual([200, { enderecos: ['https://x/a', null, 'https://x/b'] }]); expect(assinar).toHaveBeenCalledWith(['a', 'sumiu', 'b'], 300)
  vi.unstubAllGlobals()
})
