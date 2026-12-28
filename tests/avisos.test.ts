import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { rodar, type Rpc } from '../servidor/avisos'
import { b64, cifrar, de64, enviar, gerarChaves, vapid } from '../servidor/push'
import { novoBanco } from './base'

let db: PGlite, segredo = ''
const [ADM, ADM2, A, B] = [1, 2, 3, 4].map(n => `00000000-0000-0000-0000-00000000000${n}`)
const [MA, MB, CA, CB, V, L, F] = [11, 12, 21, 22, 31, 41, 51].map(n => `00000000-0000-0000-0000-0000000000${n}`)
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
async function como<T = any>(uid: string | null, sql: string, papel = uid ? 'authenticated' : 'anon'): Promise<T[]> {
  await db.exec(`begin; set local role ${papel}; set local "app.uid" = '${uid ?? ''}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
/** Chama as funções do banco como o servidor chama, com o papel service_role. */
const rpc: Rpc = async (nome, args = {}) => {
  const v = Object.values(args).map(x => Array.isArray(x) && nome === 'avisos_gravar' && typeof x[0] === 'object' ? JSON.stringify(x) : nome === 'avisos_gravar' && x === (args as any).p_avisos ? JSON.stringify(x) : x)
  await db.exec('begin; set local role service_role')
  try { const r = await db.query<any>(`select ${nome}(${Object.keys(args).map((k, i) => `${k} := $${i + 1}`).join(', ')}) as r`, v); await db.exec('commit'); return r.rows[0].r } catch (e) { await db.exec('rollback'); throw e }
}

/** Um celular de mentira: guarda a chave privada e decifra o que o servidor manda, como o navegador faria. */
async function celular(n: number) {
  const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), auth = crypto.getRandomValues(new Uint8Array(16)), pub = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))
  const hk = async (salt: BufferSource, ikm: BufferSource, info: BufferSource, t: number) => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), t * 8)
  const t = (s: string) => new TextEncoder().encode(s)
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: b64(pub), auth: b64(auth), async abrir(c: Uint8Array<ArrayBuffer>) {
    const sal = c.slice(0, 16), as = c.slice(21, 86), sec = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, k.privateKey, 256)
    const base = await hk(auth, sec, new Uint8Array([...t('WebPush: info\0'), ...pub, ...as]), 32), ch = await hk(sal, base, t('Content-Encoding: aes128gcm\0'), 16), iv = await hk(sal, base, t('Content-Encoding: nonce\0'), 12)
    const p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', ch, 'AES-GCM', false, ['decrypt']), c.slice(86)))
    return JSON.parse(new TextDecoder().decode(p.slice(0, p.lastIndexOf(2))))
  } }
}
type Cel = Awaited<ReturnType<typeof celular>>
const cels: Cel[] = []
/** Processa a fila e devolve o que cada celular mostrou. */
async function processar(dia: 'dia' | 'tarde' | null = null, resposta = 201) {
  const vistos: Record<number, any[]> = {}, cabs: Headers[] = []
  const buscar = (async (url: string, o: RequestInit) => { const i = cels.findIndex(c => c.endpoint === url); cabs.push(new Headers(o.headers)); (vistos[i] ??= []).push(await cels[i].abrir(o.body as Uint8Array<ArrayBuffer>)); return new Response(null, { status: resposta }) }) as unknown as typeof fetch
  const r = await rodar(rpc, segredo, dia, 'https://exemplo.com/', Date.now(), buscar)
  return { r, vistos, cabs }
}
const registrar = (uid: string, c: Pick<Cel, 'endpoint' | 'p256dh' | 'auth'>) => como(uid, `select registrar_aparelho('${c.endpoint}','${c.p256dh}','${c.auth}')`)

beforeAll(async () => {
  db = await novoBanco()
  for (const i of [0, 1, 2]) cels.push(await celular(i))
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${ADM2}','socio@x.com',now()),('${A}','a@x.com',now()),('${B}','b@x.com',now());
    insert into motoristas (id,nome) values ('${MA}','Ana Lima'),('${MB}','Beto Reis');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('socio@x.com','admin',null),('a@x.com','motorista','${MA}'),('b@x.com','motorista','${MB}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${CA}','ABC1D23','X',2.5,1000),('${CB}','ABC1234','Y',2.5,1000);
    insert into atribuicoes (caminhao_id,motorista_id) values ('${CA}','${MA}'),('${CB}','${MB}'); update eventos set feito_em = now();
    create or replace function privado.eh_noite() returns boolean language sql stable as 'select false';`)
  for (const u of [ADM, ADM2, A, B]) await como(u, 'select * from meu_acesso()')
  segredo = (await db.query<any>('select segredo from avisos_config')).rows[0].segredo
}, 60000)

it('cifra exatamente como o exemplo oficial da RFC 8291', async () => {
  const c = await cifrar('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    { sal: 'DGv6ra1nlYgDCS1FRnbzlw', privada: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', publica: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' })
  expect(b64(c)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})
it('assina a identificação do servidor para o serviço certo', async () => {
  const k = await gerarChaves(), [, t, pub] = /^vapid t=(.+), k=(.+)$/.exec(await vapid('https://web.push.apple.com/abc', k, 'https://exemplo.com/', 0))!, [h, p, s] = t.split('.')
  expect(JSON.parse(new TextDecoder().decode(de64(p)))).toEqual({ aud: 'https://web.push.apple.com', exp: 43200, sub: 'https://exemplo.com/' })
  const ch = await crypto.subtle.importKey('raw', de64(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, ch, de64(s), new TextEncoder().encode(`${h}.${p}`))).toBe(true)
})
it('separa celular desligado de serviço fora do ar', async () => {
  const k = await gerarChaves(), vai = (st: number) => enviar(cels[0], {}, k, 'https://e.com', { horas: 1, urgente: false }, (async () => new Response('', { status: st })) as unknown as typeof fetch)
  expect([await vai(201), await vai(410), await vai(503), await vai(403)]).toEqual(['ok', 'morto', 'depois', 'recusado'])
  expect(await enviar(cels[0], {}, k, 'https://e.com', { horas: 1, urgente: false }, (async () => { throw new Error('rede') }) as unknown as typeof fetch)).toBe('depois')
})

it('sem a senha não lê nem envia nada', async () => {
  expect(await rodar(rpc, null, null, 'https://e.com')).toBeNull()
  expect(await rodar(rpc, 'errada', 'dia', 'https://e.com')).toBeNull()
})
it('quem usa o app não alcança a caixa, os celulares nem as chaves', async () => {
  for (const t of ['eventos', 'avisos', 'aparelhos', 'avisos_config']) { await expect(como(A, `select * from ${t}`), t).rejects.toThrow(); await expect(como(ADM, `select * from ${t}`), t).rejects.toThrow(); await expect(como(null, `select * from ${t}`), t).rejects.toThrow() }
  for (const f of [`avisos_ler('x')`, `avisos_pegar()`, `avisos_chaves('a','b')`, `avisos_gravar('[]','{}')`, `avisos_falhou('{}','{}')`]) await expect(como(ADM, `select ${f}`), f).rejects.toThrow(/permission denied/)
  for (const f of ['meus_avisos()', 'ler_avisos()', `registrar_aparelho('a','b','c')`]) await expect(como(null, `select ${f}`), f).rejects.toThrow(/permission denied/)
  await expect(como(ADM, 'select privado.chamar_avisos(true)')).rejects.toThrow()
})
it('só aceita endereço de serviço de notificação conhecido', async () => {
  for (const e of ['https://evil.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/fcm.googleapis.com/', 'http://169.254.169.254/']) await expect(registrar(A, { ...cels[0], endpoint: e }), e).rejects.toThrow()
  for (const e of ['https://web.push.apple.com/q', 'https://updates.push.services.mozilla.com/w', 'https://wns2-by3p.notify.windows.com/w']) await registrar(B, { ...cels[0], endpoint: e })
  await db.exec('delete from aparelhos; update eventos set feito_em = now()')
})
it('ligar no celular cria a chave e já manda a confirmação só para ele', async () => {
  await registrar(ADM, cels[0]); await registrar(A, cels[1])
  const { vistos, cabs } = await processar()
  expect(vistos[0]).toEqual([expect.objectContaining({ titulo: 'Notificações ligadas', link: '/', n: 1 })]); expect(vistos[1]).toHaveLength(1)
  expect(cabs[0].get('content-encoding')).toBe('aes128gcm')
  const { chave } = (await como(A, 'select meus_avisos() as r'))[0].r
  expect(cabs[0].get('authorization')).toContain(`k=${chave}`)
  await registrar(A, cels[1]) // abrir o app de novo não repete a confirmação
  expect((await processar()).vistos).toEqual({})
})
it('nova viagem avisa o motorista dela; saída avisa os administradores', async () => {
  await como(ADM, `insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,dias_previstos) values ('${V}','${CA}','${MA}','Curitiba, PR','São Paulo, SP','${hoje}',400,2)`)
  let x = (await processar()).vistos
  expect(x[1][0]).toMatchObject({ titulo: 'Nova viagem' }); expect(x[1][0].corpo).toContain('Curitiba → São Paulo'); expect(x[0]).toBeUndefined()
  await como(A, `select iniciar_viagem('${V}',1000)`)
  x = (await processar()).vistos
  expect(x[0][0]).toMatchObject({ titulo: 'ABC1D23 saiu para São Paulo', link: `/viagens?v=${V}` }); expect(x[1]).toBeUndefined()
})
it('salvar de novo sem mudar nada não avisa; mudar destino avisa; trocar o motorista avisa os dois', async () => {
  await registrar(B, cels[2]); await processar()
  await como(ADM, `update viagens set carga='x', origem=origem where id='${V}'`)
  expect((await processar()).vistos).toEqual({})
  await como(ADM, `update viagens set destino='Santos, SP' where id='${V}'`)
  expect((await processar()).vistos[1][0].titulo).toBe('Viagem alterada')
  await como(ADM, `update viagens set motorista_id='${MB}' where id='${V}'`)
  const x = (await processar()).vistos
  expect(x[1][0].titulo).toBe('Viagem passou para outro motorista'); expect(x[2][0].titulo).toBe('Nova viagem')
  await como(ADM, `update viagens set motorista_id='${MA}' where id='${V}'`); await processar()
})
it('valor do frete: só avisa ao liberar, e o aviso não mostra o valor', async () => {
  await como(ADM, `insert into viagem_fretes (id,viagem_id,valor) values ('${F}','${V}',5000)`)
  expect((await processar()).vistos).toEqual({})
  await como(ADM, `update viagem_fretes set visivel_motorista=true where id='${F}'`)
  const x = (await processar()).vistos[1][0]
  expect(x.titulo).toBe('Valor do frete liberado'); expect(JSON.stringify(x)).not.toMatch(/5\.?000/)
})
it('gasto de oficina avisa os administradores e nunca é perdido por causa do aviso', async () => {
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,viagem_id,tipo,valor,data) values ('${CA}','${MA}','${V}','pedagio',50,'${hoje}')`)
  expect((await processar()).vistos).toEqual({})
  await como(A, `insert into lancamentos (id,caminhao_id,motorista_id,viagem_id,tipo,valor,data) values ('${L}','${CA}','${MA}','${V}','pneus',900,'${hoje}')`)
  expect((await processar()).vistos[0][0].titulo).toBe('ABC1D23: Pneus, R$ 900,00')
  await db.exec('alter table eventos rename to eventos_x')
  try { await como(A, `insert into lancamentos (caminhao_id,motorista_id,viagem_id,tipo,valor,data) values ('${CA}','${MA}','${V}','outros',10,'${hoje}')`) } finally { await db.exec('alter table eventos_x rename to eventos') }
  expect((await db.query('select 1 from lancamentos where valor=10')).rows).toHaveLength(1)
})
it('serviço fora do ar tenta de novo; celular desinstalado sai da lista', async () => {
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${CA}','${MA}','pneus',100,'${hoje}')`)
  expect((await processar(null, 503)).r!.falhas).toBe(1)
  expect((await processar()).vistos[0]).toHaveLength(1)
  expect((await processar()).vistos).toEqual({})
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${CA}','${MA}','pneus',101,'${hoje}')`)
  await processar(null, 410)
  expect((await db.query(`select 1 from aparelhos where endpoint='${cels[0].endpoint}'`)).rows).toHaveLength(0)
  await registrar(ADM, cels[0]); await processar()
})
it('de madrugada só o urgente toca; o resto espera as 6h', async () => {
  await db.exec(`create or replace function privado.eh_noite() returns boolean language sql stable as 'select true'`)
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${CA}','${MA}','pneus',102,'${hoje}')`)
  await como(ADM, `insert into adiantamentos (viagem_id,valor,forma_pagamento) values ('${V}',800,'pix')`)
  const x = (await processar()).vistos
  expect(x[0]).toBeUndefined(); expect(x[1][0]).toMatchObject({ titulo: 'Adiantamento registrado', corpo: 'R$ 800,00 em pix, viagem para Santos.' })
  await db.exec(`create or replace function privado.eh_noite() returns boolean language sql stable as 'select false'`)
  expect((await processar()).vistos[0]).toHaveLength(1)
})
it('grupo silenciado fica na lista do app sem tocar o celular', async () => {
  await como(ADM, `select silenciar_avisos('{oficina}')`)
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${CA}','${MA}','pneus',103,'${hoje}')`)
  expect((await processar()).vistos).toEqual({})
  const r = (await como(ADM, 'select meus_avisos() as r'))[0].r
  expect(r.off).toEqual(['oficina']); expect(r.avisos.some((a: any) => a.titulo.includes('103,00') && !a.lido_em)).toBe(true)
  await expect(como(ADM, `select silenciar_avisos('{tudo}')`)).rejects.toThrow()
  await como(ADM, 'select ler_avisos()')
  expect((await como(ADM, 'select meus_avisos() as r'))[0].r.avisos.every((a: any) => a.lido_em)).toBe(true)
  expect((await db.query<any>(`select count(*)::int n from avisos where email='a@x.com' and lido_em is not null`)).rows[0].n).toBe(0)
})
it('avisos do dia chegam juntos e não se repetem', async () => {
  await db.exec(`update motoristas set cnh_validade = '${hoje}'::date + 5; insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data,pago_por,vencimento) values ('${CA}','${MA}','pneus',1200,'${hoje}','empresa','${hoje}'::date + 2); update eventos set feito_em = now()`)
  const x = (await processar('dia')).vistos
  expect(x[0]).toHaveLength(1); expect(x[0][0]).toMatchObject({ titulo: '3 notificações da frota', link: '/?avisos=1' }); expect(x[0][0].corpo).toContain('Conta vence em 2 dias')
  expect(x[2][0].titulo).toBe('Sua CNH vence em 5 dias')
  expect((await processar('dia')).vistos).toEqual({})
})
it('o celular que troca de dono para de receber os avisos do anterior', async () => {
  await registrar(A, cels[0]); await processar()
  await como(ADM, `update viagens set destino='Campinas, SP' where id='${V}'`)
  const x = (await processar()).vistos
  expect(x[0][0].titulo).toBe('Viagem alterada')
  await como(ADM, `select remover_aparelho('${cels[0].endpoint}')`) // não é mais dele: nada muda
  expect((await db.query(`select 1 from aparelhos where endpoint='${cels[0].endpoint}'`)).rows).toHaveLength(1)
  await como(A, `select remover_aparelho('${cels[0].endpoint}')`)
  expect((await db.query(`select 1 from aparelhos where endpoint='${cels[0].endpoint}'`)).rows).toHaveLength(0)
})
