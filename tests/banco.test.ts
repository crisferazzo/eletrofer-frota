import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { novoBanco } from './base'

let db: PGlite
const [ADM, A, B, X] = [1, 2, 3, 4].map(n => `00000000-0000-0000-0000-00000000000${n}`)
const [MA, MB, CA, CB, VA, VB] = [11, 12, 21, 22, 31, 32].map(n => `00000000-0000-0000-0000-0000000000${n}`)

async function como<T = any>(uid: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'}; set local "app.uid" = '${uid ?? ''}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) }
  catch (e) { await db.exec('rollback'); throw e }
}
const lanca = (uid: string, m: string, c: string, extra = '') =>
  como(uid, `insert into lancamentos (caminhao_id, motorista_id, tipo, valor ${extra ? ', viagem_id' : ''}) values ('${c}','${m}','pedagio',10 ${extra})`)

beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','Chefe@x.com',now()),('${A}','a@x.com',now()),('${B}','b@x.com',now()),('${X}','naoconfirmado@x.com',null);
    insert into motoristas (id,nome) values ('${MA}','A'),('${MB}','B');
    insert into motorista_custos (motorista_id,salario_mensal) values ('${MA}',3000);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('a@x.com','motorista','${MA}'),('b@x.com','motorista','${MB}'),('naoconfirmado@x.com','admin',null);
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${CA}','ABC1D23','X',2.5,1000),('${CB}','ABC1234','Y',2.5,1000);
    insert into atribuicoes (caminhao_id,motorista_id) values ('${CA}','${MA}'),('${CB}','${MB}');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto) values ('${VA}','${CA}','${MA}','o','d',current_date,100),('${VB}','${CB}','${MB}','o','d',current_date,100);
    insert into viagem_fretes (viagem_id,valor,forma_pagamento) values ('${VA}',5000,'carta_frete');
    insert into financiamentos values ('${CA}',480000,20,40,'2027-01-10');`)
  for (const u of [ADM, A, B]) await como(u, 'select * from meu_acesso()')
}, 60000)

it('vincula pelo e-mail verificado e ignora não verificado', async () => {
  expect((await como(ADM, 'select * from meu_acesso()'))[0].papel).toBe('admin')
  expect(await como(X, 'select * from meu_acesso()')).toHaveLength(0)
  expect(await como(X, 'select * from caminhoes')).toHaveLength(0)
})
it('anônimo não lê tabelas nem executa funções', async () => {
  for (const t of ['caminhoes', 'viagens', 'acessos', 'parametros', 'viagem_fretes', 'adiantamentos']) await expect(como(null, `select * from ${t}`)).rejects.toThrow()
  await expect(como(null, 'select * from meu_acesso()')).rejects.toThrow()
  await expect(como(null, 'select preco_diesel()')).rejects.toThrow()
})
it('motorista só vê o que é dele e nunca valores sigilosos', async () => {
  for (const t of ['caminhoes', 'viagens', 'motoristas', 'atribuicoes']) expect(await como(A, `select * from ${t}`), t).toHaveLength(1)
  for (const t of ['viagem_fretes', 'motorista_custos', 'caminhao_custos', 'financiamentos', 'parametros', 'acessos']) expect(await como(A, `select * from ${t}`), t).toHaveLength(0)
  await expect(como(A, `insert into financiamentos values ('${CB}',1,0,1,'2027-01-10')`)).rejects.toThrow()
  expect(await como(ADM, 'select * from financiamentos')).toHaveLength(1)
  expect((await como(ADM, 'select * from viagem_fretes'))[0].forma_pagamento).toBe('carta_frete')
  await expect(como(ADM, `update viagem_fretes set forma_pagamento='boleto'`)).rejects.toThrow()
})
it('motorista não vira admin nem altera viagem ou cadastro', async () => {
  expect(await como(A, `update acessos set papel='admin'`)).toHaveLength(0)
  await expect(como(A, `insert into acessos (email,papel) values ('z@x.com','admin')`)).rejects.toThrow()
  expect(await como(A, `update viagens set km_previsto=1`)).toHaveLength(0)
  expect(await como(A, `update caminhoes set km_atual=0`)).toHaveLength(0)
  await expect(como(A, `select atribuir_caminhao('${CB}','${MA}')`)).rejects.toThrow()
})
it('motorista lança só no próprio caminhão e viagem', async () => {
  await lanca(A, MA, CA); await lanca(A, MA, CA, `,'${VA}'`)
  await expect(lanca(A, MA, CB)).rejects.toThrow()
  await expect(lanca(A, MB, CB)).rejects.toThrow()
  await expect(lanca(A, MA, CA, `,'${VB}'`)).rejects.toThrow()
  expect(await como(B, 'select * from lancamentos')).toHaveLength(0)
  expect(await como(ADM, 'select * from lancamentos')).toHaveLength(2)
})
it('apaga o próprio lançamento só em 24h', async () => {
  await db.exec(`update lancamentos set criado_em = now() - interval '2 days' where viagem_id is null`)
  expect(await como(A, 'delete from lancamentos')).toHaveLength(1)
})
it('inicia e conclui a viagem, tolera reenvio, protege a alheia', async () => {
  await expect(como(A, `select iniciar_viagem('${VB}',1)`)).rejects.toThrow()
  await como(A, `select iniciar_viagem('${VA}',1000)`)
  await expect(como(A, `select concluir_viagem('${VA}',900)`)).rejects.toThrow()
  for (let i = 0; i < 2; i++) await como(A, `select concluir_viagem('${VA}',1120)`)
  expect((await como(ADM, `select status, km_final from viagens where id='${VA}'`))[0]).toEqual({ status: 'concluida', km_final: 1120 })
  expect((await como(ADM, `select km_atual from caminhoes where id='${CA}'`))[0].km_atual).toBe(1120)
})
it('hodômetro ignora salto absurdo', async () => {
  for (const km of [1300, 999999]) await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,litros,km) values ('${CA}','${MA}','combustivel',10,2,${km})`)
  expect((await como(ADM, `select km_atual from caminhoes where id='${CA}'`))[0].km_atual).toBe(1300)
})
it('comprovante só na própria pasta', async () => {
  await como(A, `insert into storage.objects (bucket_id,name) values ('comprovantes','${MA}/1.jpg')`)
  await expect(como(A, `insert into storage.objects (bucket_id,name) values ('comprovantes','${MB}/1.jpg')`)).rejects.toThrow()
  expect(await como(B, 'select * from storage.objects')).toHaveLength(0)
})
it('mecânico incluído pelo motorista fica na base, sem duplicar, e o histórico não mostra valores', async () => {
  const [P1, P2, S1] = [41, 42, 51].map(n => `00000000-0000-0000-0000-0000000000${n}`), res = (u: string | null, p: string, nome: string, s = 'carburador') => como(u, `select * from resolver_oficina('${p}','${nome}','${S1}','${s}')`)
  const [a] = await res(A, P1, ' Oficina  do Zé '), [b] = await res(B, P2, 'oficina do zé')
  expect(a.prestador_id).toBe(P1); expect(b).toEqual(a) // mesmo nome: usa o primeiro cadastro, e o serviço que já existia
  expect((await como(B, 'select nome from prestadores'))).toEqual([{ nome: 'Oficina do Zé' }])
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,prestador_id,servico_id) values ('${CA}','${MA}','mecanica',777,'${P1}','${a.servico_id}')`)
  await expect(como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,prestador_id) values ('${CA}','${MA}','pedagio',5,'${P1}')`)).rejects.toThrow()
  const h = (await como(B, 'select historico_oficina() h'))[0].h
  expect(h).toHaveLength(1); expect(h[0]).toMatchObject({ caminhao_id: CA, prestador_id: P1 }); expect(JSON.stringify(h).replace(/[0-9a-f-]{36}/g, '')).not.toContain('777')
  await expect(res(null, P2, 'Outro')).rejects.toThrow(); await expect(res(X, P2, 'Outro')).rejects.toThrow()
  expect((await como(X, 'select historico_oficina() h'))[0].h).toEqual([])
  await expect(como(A, `insert into prestadores (nome) values ('Direto')`)).rejects.toThrow(); expect(await como(A, `update prestadores set nome='Zero'`)).toHaveLength(0)
  expect(await como(A, `update servicos set retorno_dias=1`)).toHaveLength(0); expect(await como(ADM, `update prestadores set ativo=false where id='${P1}'`)).toHaveLength(1)
})
it('valor do frete: oculto por padrão, liberado frete a frete, e só para o motorista da viagem', async () => {
  const cargas = async (u: string) => (await como(u, 'select minhas_cargas() c'))[0].c
  await como(ADM, `insert into viagem_fretes (viagem_id,trecho,peso_t,valor_t,valor,vale_pedagio,ordem) values ('${VA}','PG → Paranaguá',45.740,163,7455.62,321,1)`)
  let c = await cargas(A); expect(c).toHaveLength(2); expect(c[1]).toMatchObject({ trecho: 'PG → Paranaguá', peso_t: 45.74, valor: null, valor_t: null, vale_pedagio: null, forma_pagamento: null })
  const semId = JSON.stringify(c.map(({ id: _, ...x }: any) => x)) // o id é sorteado e pode conter esses números
  for (const x of ['5000', '7455', '163', '321', 'carta_frete']) expect(semId).not.toContain(x)
  expect(await como(A, 'update viagem_fretes set visivel_motorista = true')).toHaveLength(0) // não se libera sozinho
  expect(await como(ADM, `update viagem_fretes set visivel_motorista = true where trecho is not null`)).toHaveLength(1)
  c = await cargas(A); expect(c[0].valor).toBeNull(); expect(c[1]).toMatchObject({ valor: 7455.62, valor_t: 163, vale_pedagio: 321 })
  expect(JSON.stringify(c)).not.toContain('5000'); expect(await como(A, 'select * from viagem_fretes')).toHaveLength(0)
  expect(await cargas(B)).toEqual([]); expect(await cargas(X)).toEqual([]); await expect(como(null, 'select minhas_cargas()')).rejects.toThrow()
  await como(ADM, `update viagem_fretes set visivel_motorista = false`); expect((await cargas(A))[1].valor).toBeNull()
  await expect(como(ADM, `insert into viagem_fretes (viagem_id,peso_t,valor_t,valor) values ('${VA}',10,100,900)`)).rejects.toThrow()
})
it('adiantamento: o motorista vê o dele e não altera', async () => {
  await como(ADM, `insert into adiantamentos (viagem_id,valor,forma_pagamento) values ('${VA}',500,'pix')`)
  expect(await como(A, 'select * from adiantamentos')).toHaveLength(1); expect(await como(B, 'select * from adiantamentos')).toHaveLength(0)
  await expect(como(A, `insert into adiantamentos (viagem_id,valor) values ('${VA}',1)`)).rejects.toThrow()
  expect(await como(A, 'update adiantamentos set valor=1')).toHaveLength(0); expect(await como(A, 'delete from adiantamentos')).toHaveLength(0)
})
it('gasto: quem pagou e vencimento só em conta da empresa', async () => {
  const g = (x: string) => como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,pago_por,vencimento) values ('${CA}','${MA}','outros',10,${x})`)
  await g(`'empresa','2027-01-10'`); await g(`'motorista',null`)
  await expect(g(`'motorista','2027-01-10'`)).rejects.toThrow(); await expect(g(`'outro',null`)).rejects.toThrow()
})
it('cada administrador escolhe os próprios painéis', async () => {
  expect((await como(ADM, `select paineis from acessos where email='chefe@x.com'`))[0].paineis).toEqual(['saldo', 'decisoes'])
  expect(await como(ADM, `update acessos set paineis='{mapa}' where email='chefe@x.com'`)).toHaveLength(1)
  for (const p of ['{}', '{outro}']) await expect(como(ADM, `update acessos set paineis='${p}' where email='chefe@x.com'`)).rejects.toThrow()
  expect(await como(A, `update acessos set paineis='{mapa}'`)).toHaveLength(0)
})
it('clientes, vencimentos e recebimento são só do administrador', async () => {
  const K = '00000000-0000-0000-0000-000000000061'
  await como(ADM, `insert into clientes (id,nome,prazo_dias) values ('${K}','Metalúrgica Sul',28)`); await expect(como(ADM, `insert into clientes (nome) values ('metalúrgica sul')`)).rejects.toThrow()
  expect(await como(ADM, `update viagem_fretes set cliente_id='${K}', vencimento='2027-01-20', recebido=100, recebido_em=current_date where trecho is null`)).toHaveLength(1)
  await como(ADM, `insert into documentos values ('${CA}','seguro','2027-02-01')`); await expect(como(ADM, `insert into documentos values ('${CA}','outro','2027-02-01')`)).rejects.toThrow()
  for (const t of ['clientes', 'documentos', 'acertos']) { expect(await como(A, `select * from ${t}`), t).toHaveLength(0); await expect(como(null, `select * from ${t}`)).rejects.toThrow() }
  const c = JSON.stringify((await como(A, 'select minhas_cargas() c'))[0].c); for (const x of [K, '2027-01-20', 'recebido']) expect(c).not.toContain(x)
})
it('quem lança não marca a própria conta como paga nem como conferida', async () => {
  const g = (col: string, v: string) => como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,pago_por,vencimento,${col}) values ('${CA}','${MA}','outros',10,'empresa','2027-01-10',${v})`)
  await expect(g('pago_em', 'current_date')).rejects.toThrow(); await expect(g('conferido', 'true')).rejects.toThrow(); await g('conferido', 'false')
  await expect(como(ADM, `insert into lancamentos (caminhao_id,tipo,valor,pago_por,pago_em) values ('${CA}','outros',10,'motorista',current_date)`)).rejects.toThrow()
})
it('corrige o próprio gasto em 24 horas, e o km errado sai do caminhão', async () => {
  const L1 = '00000000-0000-0000-0000-000000000071', km = async () => (await como(ADM, `select km_atual k from caminhoes where id='${CA}'`))[0].k
  const cor = (u: string | null, k: number, v = 20) => como(u, `select corrigir_lancamento('${L1}',current_date,${v},4,${k},true,'ok','motorista',null)`)
  const antes = await km(); await como(A, `insert into lancamentos (id,caminhao_id,motorista_id,tipo,valor,litros,km) values ('${L1}','${CA}','${MA}','combustivel',10,2,${antes + 9000})`); expect(await km()).toBe(antes + 9000)
  await cor(A, antes + 90); expect(await km()).toBe(antes + 90)
  expect((await como(ADM, `select valor::float v, litros::float l, tanque_cheio t, descricao d from lancamentos where id='${L1}'`))[0]).toEqual({ v: 20, l: 4, t: true, d: 'ok' })
  await expect(cor(B, 1)).rejects.toThrow('não encontrado'); await expect(cor(null, 1)).rejects.toThrow(); await expect(cor(A, antes + 90, -5)).rejects.toThrow()
  await db.exec(`update lancamentos set criado_em = now() - interval '2 days' where id='${L1}'`); await expect(cor(A, antes + 95)).rejects.toThrow('24 horas'); await cor(ADM, antes + 95, 33)
  expect(await como(A, `update lancamentos set valor=1`)).toHaveLength(0)
})
it('acerto: o motorista vê só o que vai receber, e só ele confirma', async () => {
  const meus = async (u: string) => (await como(u, 'select meus_acertos() a'))[0].a
  const fecha = () => como(ADM, `insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo,concorda,respondido_em) values ('${VA}','${MA}',98765,7.77,500,60,100,300,0,360,true,now())`)
  await fecha(); let a = await meus(A); expect(a).toHaveLength(1); expect(a[0]).toMatchObject({ saldo: 360, concorda: null }); for (const x of ['98765', '7.77', 'frete', 'pct', 'comissao', 'diarias', 'gastos', 'adiantado']) expect(JSON.stringify(a)).not.toContain(x)
  expect(await meus(B)).toEqual([]); await expect(como(B, `select responder_acerto('${VA}',true)`)).rejects.toThrow('reaberto'); await expect(como(ADM, `select responder_acerto('${VA}',true)`)).rejects.toThrow()
  await expect(como(ADM, `update acertos set concorda=true, respondido_em=now()`)).rejects.toThrow('Só o motorista'); await expect(como(ADM, `update acertos set saldo=1`)).rejects.toThrow()
  await como(A, `select responder_acerto('${VA}',false,'Faltou o pedágio')`); expect((await meus(A))[0]).toMatchObject({ concorda: false, motivo: 'Faltou o pedágio' })
  await como(ADM, `update acertos set gastos=150, saldo=410`); expect((await meus(A))[0]).toMatchObject({ concorda: null, motivo: null, saldo: 410 }) // valor novo pede nova resposta
  await como(A, `select responder_acerto('${VA}',true)`); await como(A, `select responder_acerto('${VA}',false,'mudei')`); expect((await meus(A))[0]).toMatchObject({ concorda: true, motivo: null }) // confirmado não volta atrás
  await como(ADM, `update acertos set pago_em=current_date, forma_pagamento='pix'`); expect((await meus(A))[0]).toMatchObject({ concorda: true, forma_pagamento: 'pix' })
  await como(A, `insert into lancamentos (id,caminhao_id,motorista_id,viagem_id,tipo,valor) values ('00000000-0000-0000-0000-000000000072','${CA}','${MA}','${VA}','outros',10)`)
  await expect(como(A, `select corrigir_lancamento('00000000-0000-0000-0000-000000000072',current_date,20,null,null,false,null,'motorista',null)`)).rejects.toThrow('fechado')
})
it('guia do primeiro acesso é de cada pessoa', async () => {
  const g = async (u: string) => (await como(u, 'select meus_avisos() m'))[0].m.guia
  expect(await g(A)).toBe(false); await como(A, 'select marcar_guia()'); expect(await g(A)).toBe(true); expect(await g(B)).toBe(false); await expect(como(null, 'select marcar_guia()')).rejects.toThrow()
})
it('troca de motorista encerra só o vínculo daquele caminhão; acesso desativado perde tudo', async () => {
  await como(ADM, `select atribuir_caminhao('${CA}','${MB}')`)
  const at = await como<any>(ADM, 'select * from atribuicoes where fim is null'); expect(at.filter(a => a.caminhao_id === CA).map(a => a.motorista_id)).toEqual([MB]); expect(at.filter(a => a.caminhao_id !== CA && a.motorista_id === MB)).toHaveLength(1)
  await como(ADM, `update acessos set ativo=false where email='b@x.com'`)
  expect(await como(B, 'select * from viagens')).toHaveLength(0)
})

const P1 = '00000000-0000-0000-0000-000000000071', P2 = '00000000-0000-0000-0000-000000000072', P3 = '00000000-0000-0000-0000-000000000073', VR = '00000000-0000-0000-0000-000000000074'
it('rota: o motorista grava só na viagem aberta dele, e mudar o destino apaga a rota', async () => {
  await db.exec(`insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto) values ('${VR}','${CA}','${MA}','Curitiba, PR','Santos, SP',current_date,400)`)
  const poe = (uid: string, v: string) => como(uid, `insert into viagem_rotas (viagem_id,nome,km,minutos,tem_pedagio,linha,postos) values ('${v}','Principal',400,400,true,'abcd','[["P",-24,-48]]')`)
  await poe(A, VR); await expect(poe(B, VR)).rejects.toThrow(); expect(await como(B, 'select * from viagem_rotas')).toHaveLength(0); expect(await como(ADM, `select * from viagem_rotas where viagem_id='${VR}'`)).toHaveLength(1)
  await expect(como(A, `update viagem_rotas set postos='{}' where viagem_id='${VR}'`)).rejects.toThrow()
  await como(ADM, `update viagens set carga='x' where id='${VR}'`); expect(await como(A, 'select * from viagem_rotas')).toHaveLength(1)
  await como(ADM, `update viagens set destino='Registro, SP' where id='${VR}'`); expect(await como(A, 'select * from viagem_rotas')).toHaveLength(0)
})
it('postos: o lugar decide se é o mesmo; sem lugar, o nome', async () => {
  await db.exec(`update acessos set ativo=true where email='b@x.com'`)
  const r = async (uid: string, id: string, nome: string, onde = 'null,null') => (await como(uid, `select resolver_posto('${id}','${nome}',${onde}) as id`))[0].id
  expect(await r(A, P1, 'Posto  Alfa')).toBe(P1); expect(await r(B, P2, 'posto alfa')).toBe(P1)
  expect(await r(A, P2, 'Posto Alfa', '-24.5,-48')).toBe(P1) // o mesmo nome ainda sem lugar: ganha o lugar
  expect(await r(B, P2, 'Outro nome', '-24.501,-48')).toBe(P1); expect(await r(B, P2, 'Posto Alfa', '-20,-44')).toBe(P2) // homônimo longe é outro posto
  await expect(como(null, `select resolver_posto('${P3}','x y',null,null)`)).rejects.toThrow(); await expect(r(X, P3, 'Posto X')).rejects.toThrow()
})
it('preço por posto é da frota toda, sem dizer quem abasteceu; erro de digitação não entra', async () => {
  const g = (uid: string, m: string, c: string, valor: number, d: string) => como(uid, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,litros,km,data,posto_id) values ('${c}','${m}','combustivel',${valor},100,1200,current_date - ${d},'${P1}')`)
  await g(ADM, MA, CA, 600, '3'); await g(ADM, MB, CB, 580, '1'); await g(ADM, MA, CA, 58, '0')
  const [{ x }] = await como(A, 'select postos_da_frota() as x'), p = x.find((y: any) => y.id === P1); expect(+p.preco).toBe(5.8); expect(p.n).toBe(2); expect(Object.keys(p).sort()).toEqual(['ativo', 'em', 'id', 'lat', 'lon', 'n', 'nome', 'preco'])
  expect(await como(A, 'select * from postos')).toHaveLength(0); await expect(como(A, `insert into postos (nome) values ('Direto')`)).rejects.toThrow(); expect((await como(X, 'select postos_da_frota() as x'))[0].x).toBeNull(); await expect(como(null, 'select postos_da_frota()')).rejects.toThrow()
  await expect(como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,posto_id) values ('${CA}','${MA}','pedagio',10,'${P1}')`)).rejects.toThrow()
})
it('leitura do marcador: só no próprio caminhão e com valores possíveis', async () => {
  await db.exec(`update caminhoes set tanque_litros=500 where id='${CA}'`); const km = (await como(A, `select km_atual from caminhoes where id='${CA}'`))[0].km_atual
  await como(A, `select informar_tanque('${CA}',${km + 50},180)`); expect((await como(A, `select km_atual, medidor_km, medidor_litros from caminhoes where id='${CA}'`))[0]).toMatchObject({ km_atual: km + 50, medidor_km: km + 50 })
  await expect(como(A, `select informar_tanque('${CA}',${km + 50},900)`)).rejects.toThrow('quantidade'); await expect(como(A, `select informar_tanque('${CB}',${km},100)`)).rejects.toThrow(); await expect(como(A, `select informar_tanque('${CA}',999999,100)`)).rejects.toThrow('km')
})
it('aparência do caminhão: só valores conhecidos, e só o administrador muda', async () => {
  expect(await como(ADM, `update caminhoes set cor='#c3161c', carroceria='prancha', cabine='alta' where id='${CA}'`)).toHaveLength(1)
  for (const x of ["cor='red'", "carroceria='nave'", "cabine='x'"]) await expect(como(ADM, `update caminhoes set ${x} where id='${CA}'`)).rejects.toThrow()
  expect(await como(A, `update caminhoes set cor='#000000'`)).toHaveLength(0)
})
