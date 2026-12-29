import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Atendimento chamando o banco direto, sem as telas do app. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, M1, M2, C1, C2, VP, VA, VF, FP, FA, FF, K] = [10, 11, 12, 21, 22, 31, 32, 41, 42, 43, 51, 52, 53, 61].map(id)
async function como<T = any>(uid: string, sql: string, p: unknown[] = []): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql, p); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]
const via = (o = {}) => ({ id: VP, caminhao_id: C1, motorista_id: M1, origem: 'Curitiba, PR', destino: 'Santos, SP', carga: null, status: 'planejada', data_saida: '2026-12-28', dias_previstos: 2, km_previsto: 400, km_vazio: 400, pedagio_previsto: 90, ...o })
const fre = (o = {}) => ({ id: FP, viagem_id: VP, valor: 5000, vale_pedagio: 0, recebido_por: 'empresa', ordem: 0, cliente_id: K, ...o })
const salva = (v: object, fs: object[], uid = AT) => como(uid, 'select atendimento_salvar_viagem($1::jsonb, $2::jsonb)', [JSON.stringify(v), JSON.stringify(fs)])

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now());
    insert into motoristas (id,nome) values ('${M1}','A'),('${M2}','B'); insert into motorista_custos (motorista_id,salario_mensal) values ('${M1}',3000);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000),('${C2}','ABC1234','Y',2.5,1000); insert into caminhao_custos (caminhao_id) values ('${C1}');
    insert into atribuicoes (caminhao_id,motorista_id,inicio) values ('${C1}','${M1}',current_date-30);
    insert into clientes (id,nome) values ('${K}','Cliente');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,status,km_inicial,km_final,data_chegada) values
      ('${VP}','${C1}','${M1}','o','d',current_date,100,'planejada',null,null,null),('${VA}','${C1}','${M1}','o','d',current_date-1,100,'em_andamento',1000,null,null),('${VF}','${C1}','${M1}','o','d',current_date-9,100,'concluida',800,1000,current_date-8);
    insert into viagem_fretes (id,viagem_id,valor,cliente_id,recebido,recebido_em) values ('${FP}','${VP}',4000,'${K}',0,null),('${FA}','${VA}',3000,'${K}',500,current_date),('${FF}','${VF}',2000,'${K}',0,null);
    insert into lancamentos (caminhao_id,motorista_id,viagem_id,tipo,valor) values ('${C1}','${M1}','${VA}','outros',50); insert into adiantamentos (viagem_id,valor) values ('${VA}',100);
    insert into documentos values ('${C1}','ipva',current_date); insert into financiamentos (caminhao_id,valor_total,parcelas_pagas,parcelas_restantes,proximo_vencimento) values ('${C1}',1000,1,5,current_date);
    insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo) values ('${VF}','${M1}',2000,1,20,0,0,0,0,20);
    insert into storage.objects (bucket_id,name) values ('comprovantes','${M1}/x.jpg');`)
  for (const u of [ADM, AT, MOT]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('entra como atendimento e vê só o que precisa', async () => {
  expect(await como(AT, 'select * from meu_acesso()')).toEqual([{ papel: 'atendimento', motorista_id: null }])
  for (const [t, n] of [['motoristas', 2], ['caminhoes', 2], ['atribuicoes', 1], ['viagens', 3], ['clientes', 1]] as const) expect(await como(AT, `select * from ${t}`), t).toHaveLength(n)
  for (const t of ['motorista_custos', 'caminhao_custos', 'financiamentos', 'viagem_fretes', 'lancamentos', 'adiantamentos', 'acertos', 'parametros', 'acessos', 'storage.objects']) { expect(await como(AT, `select * from ${t}`), t).toHaveLength(0); expect(await como(ADM, `select * from ${t}`), t).not.toHaveLength(0) }
})
it('nenhuma tabela nova fica aberta ao atendimento sem alguém decidir', async () => {
  const r = await db.query<{ t: string }>(`select distinct tablename t from pg_policies where schemaname='public' and coalesce(qual,'')||coalesce(with_check,'') like '%eh_atendimento%' order by 1`)
  expect(r.rows.map(x => x.t)).toEqual(['atribuicoes', 'caminhoes', 'clientes', 'deposito_movimentos', 'depositos', 'documentos', 'maquina_valores', 'maquinas', 'motoristas', 'obra_assinaturas', 'obra_horas', 'obra_maquinas', 'obra_valores', 'obras', 'postos', 'prestadores', 'propostas', 'rascunhos', 'servicos', 'viagem_rotas', 'viagens'])
})
it('vê o valor do frete, mas não o que já foi recebido', async () => {
  const [{ r }] = await como(AT, 'select atendimento_fretes() r'); expect(r).toHaveLength(3); expect(r.find((x: any) => x.id === FA).valor).toBe(3000)
  expect(Object.keys(r[0]).filter(k => /^recebido(_em)?$/.test(k))).toEqual([])
  for (const u of [MOT, ADM]) expect((await como(u, 'select atendimento_fretes() r'))[0].r).toEqual([])
})
it('não grava onde há dinheiro, nem apaga cadastro', async () => {
  for (const q of [`update viagens set km_final=9`, `delete from viagens`, `delete from caminhoes`, `delete from motoristas`, `delete from maquinas`, `delete from postos`, `update caminhao_custos set ipva_anual=1`, `update motorista_custos set salario_mensal=1`, `delete from atribuicoes`, `update viagem_fretes set recebido=9`, `delete from viagem_fretes`, `update acessos set papel='admin'`, `update parametros set preco_diesel=1`, `delete from acertos`, `delete from clientes`]) expect(await como(AT, q), q).toHaveLength(0)
  for (const q of [`insert into acessos (email,papel) values ('eu@x.com','admin')`, `insert into adiantamentos (viagem_id,valor) values ('${VA}',9)`, `insert into viagem_fretes (viagem_id,valor) values ('${VA}',9)`, `insert into lancamentos (caminhao_id,tipo,valor) values ('${C1}','outros',9)`, `insert into clientes (nome,prazo_dias) values ('Novo',90)`]) await expect(como(AT, q), q).rejects.toThrow('row-level security')
  await expect(como(AT, `select iniciar_viagem('${VP}',2000)`)).rejects.toThrow('não encontrada'); await expect(como(AT, `select concluir_viagem('${VA}',2000)`)).rejects.toThrow('não encontrada')
  await expect(como(AT, `update clientes set prazo_dias=9`)).rejects.toThrow('prazo de pagamento')
  await expect(como(MOT, `select atribuir_caminhao('${C1}','${M1}')`)).rejects.toThrow('escritório')
})
it('cria viagem com frete e cliente novo', async () => {
  const N = id(70), F = id(71), K2 = id(72)
  // do jeito que o app envia: upsert
  await como(AT, `insert into clientes (id,nome,telefone,prazo_dias,ativo) values ('${K2}','Cliente novo',null,null,true) on conflict (id) do update set nome=excluded.nome`)
  await salva(via({ id: N, numero: 77, km_inicial: 5, status: 'planejada' }), [fre({ id: F, cliente_id: K2, visivel_motorista: true, recebido: 5000 })])
  expect(await um(`select status, km_inicial, destino from viagens where id='${N}'`)).toEqual({ status: 'planejada', km_inicial: null, destino: 'Santos, SP' })
  expect(await um(`select valor::int, recebido::int, visivel_motorista, cliente_id from viagem_fretes where id='${F}'`)).toEqual({ valor: 5000, recebido: 0, visivel_motorista: false, cliente_id: K2 })
  expect((await um(`select count(*)::int n from eventos where tipo='viagem_nova' and ref='${N}'`)).n).toBe(1)
})
it('altera a planejada, cancela, e troca os fretes', async () => {
  await db.exec(`update viagem_fretes set visivel_motorista=true where id='${FP}'`)
  await salva(via({ motorista_id: M2, caminhao_id: C2 }), [fre(), fre({ id: id(71), ordem: 1, valor: 10 })])
  expect(await um(`select motorista_id, caminhao_id from viagens where id='${VP}'`)).toEqual({ motorista_id: M2, caminhao_id: C2 }); expect(await um(`select valor::int, visivel_motorista from viagem_fretes where id='${FP}'`)).toEqual({ valor: 5000, visivel_motorista: true })
  await salva(via({ status: 'cancelada' }), [fre()]); expect((await um(`select status from viagens where id='${VP}'`)).status).toBe('cancelada'); expect((await um(`select count(*)::int n from viagem_fretes where viagem_id='${VP}'`)).n).toBe(1)
  await expect(salva(via(), [fre()])).rejects.toThrow('foi cancelada')
})
it('viagem iniciada: muda trajeto e motorista; formulário aberto antes da saída não troca nem cancela', async () => {
  const a = via({ id: VA }), f = fre({ id: FA, viagem_id: VA, valor: 3000 }), antes = await um(`select data_saida, km_inicial from viagens where id='${VA}'`)
  await salva({ ...a, status: 'concluida', km_inicial: 1, km_final: 9999 }, [f]) // formulário aberto antes da saída, ou adulterado
  expect(await um(`select data_saida, km_inicial from viagens where id='${VA}'`)).toEqual(antes); expect(await um(`select status, km_final, destino from viagens where id='${VA}'`)).toEqual({ status: 'em_andamento', km_final: null, destino: 'Santos, SP' })
  await expect(salva({ ...a, motorista_id: M2 }, [f])).rejects.toThrow('já iniciou'); await expect(salva({ ...a, status: 'cancelada' }, [f])).rejects.toThrow('já iniciou')
  await expect(salva(a, [{ ...f, valor: 1 }])).rejects.toThrow('pagamento registrado'); await expect(salva(a, [])).rejects.toThrow('pagamento registrado')
  await salva({ ...a, km_inicial: 1000, motorista_id: M2 }, [f]); expect(await um(`select motorista_id, status from viagens where id='${VA}'`)).toEqual({ motorista_id: M2, status: 'em_andamento' })
  await salva({ ...a, km_inicial: 1000, motorista_id: M2, status: 'cancelada' }, [f]); expect((await um(`select status from viagens where id='${VA}'`)).status).toBe('cancelada')
})
it('corrige a concluída até o acerto fechar', async () => {
  const c = via({ id: VF, status: 'concluida', km_inicial: 800, data_saida: '2026-12-01' }); await expect(salva(c, [])).rejects.toThrow('acerto')
  await db.exec(`delete from acertos; update viagens set data_saida='2026-12-02', data_chegada='2026-12-04' where id='${VF}'`)
  await salva(c, [fre({ id: FF, viagem_id: VF, valor: 2500 })]); expect(await um(`select status, destino, km_final, data_saida::text from viagens where id='${VF}'`)).toEqual({ status: 'concluida', destino: 'Santos, SP', km_final: 1000, data_saida: '2026-12-01' })
  await expect(salva({ ...c, status: 'cancelada' }, [])).rejects.toThrow('não pode ser cancelada')
})
it('cadastra caminhão, máquina, motorista, oficina e posto, e diz quem dirige', async () => {
  await como(AT, `insert into caminhoes (id,placa,modelo,consumo_kml) values ('${id(80)}','NOV1A23','Z',3)`); await como(AT, `update caminhoes set modelo='W', oleo='{"motor":{"cada":20000}}' where id='${id(80)}'`); await como(AT, `select atribuir_caminhao('${id(80)}','${M2}')`)
  await como(AT, `insert into documentos values ('${id(80)}','seguro',current_date)`); expect(await como(AT, `delete from documentos where caminhao_id='${id(80)}'`)).toHaveLength(1)
  await como(AT, `insert into maquinas (id,tipo,modelo) values ('${id(81)}','retroescavadeira','R')`); await como(AT, `insert into maquina_valores values ('${id(81)}',190)`); await como(AT, `insert into motoristas (id,nome) values ('${id(82)}','Novo')`)
  await como(AT, `insert into prestadores (nome) values ('Oficina X')`); await como(AT, `insert into postos (nome) values ('Posto X')`); await como(AT, `update clientes set telefone='1' where id='${K}'`)
  expect(await um(`select c.modelo, a.motorista_id from caminhoes c join atribuicoes a on a.caminhao_id=c.id where c.id='${id(80)}'`)).toEqual({ modelo: 'W', motorista_id: M2 })
})
it('libera o primeiro acesso do motorista, mas não troca o e-mail nem cria administrador', async () => {
  const ac = (m: string, e: string, a = true, u = AT) => como(u, 'select acesso_do_motorista($1,$2,$3)', [m, e, a])
  await ac(M2, ' Novo@X.com '); expect(await um(`select papel, ativo from acessos where email='novo@x.com'`)).toEqual({ papel: 'motorista', ativo: true }); expect((await um(`select count(*)::int n from eventos where tipo='acesso_novo'`)).n).toBe(1)
  await ac(M1, 'm@x.com', false); expect((await um(`select ativo from acessos where email='m@x.com'`)).ativo).toBe(false)
  await expect(ac(M1, 'outro@x.com')).rejects.toThrow('Só o administrador'); await expect(ac(M1, '')).rejects.toThrow('Só o administrador'); await expect(ac(id(83), 'chefe@x.com')).rejects.toThrow('em uso'); for (const u of [ADM, MOT]) await expect(ac(M2, 'z@x.com', true, u)).rejects.toThrow('Sem acesso')
  const [{ r }] = await como(AT, 'select acessos_dos_motoristas() r'); expect(r.map((x: any) => x.papel)).toEqual(['motorista', 'motorista'])
})
it('sabe quem não lançou gastos, sem ver valores; a comissão do frete não sai do administrador', async () => {
  const [{ r }] = await como(AT, 'select atendimento_gastos() r'); expect(Object.keys(r[0]).sort()).toEqual(['n', 'ultimo', 'viagem_id']); expect(r.find((x: any) => x.viagem_id === VA).n).toBe(1)
  await como(ADM, `update viagem_fretes set comissao_pct=8, visivel_motorista=true`); const [{ r: f }] = await como(AT, 'select atendimento_fretes() r'), [{ r: c }] = await como(MOT, 'select minhas_cargas() r')
  expect(JSON.stringify([f, c])).not.toContain('comissao'); await salva(via(), [fre({ comissao_pct: 50 })]); expect(Number((await um(`select comissao_pct p from viagem_fretes where id='${FP}'`)).p)).toBe(8)
})
it('viagem concluída, frete de outra viagem e valores impossíveis são recusados', async () => {
  await expect(salva(via({ id: VF }), [])).rejects.toThrow('acerto')
  await expect(salva(via(), [fre({ id: FF })])).rejects.toThrow('Frete não encontrado')
  for (const o of [{ valor: 'NaN' }, { valor: -1 }, { valor: 'Infinity' }, { vale_pedagio: 'NaN' }, { peso_t: 'NaN' }, { vencimento: 'infinity' }]) await expect(salva(via(), [fre(o)]), JSON.stringify(o)).rejects.toThrow()
  await expect(salva(via({ pedagio_previsto: 'NaN' }), [fre()])).rejects.toThrow('Confira'); await expect(salva(via({ destino: 'x'.repeat(30000) }), [])).rejects.toThrow('Confira')
  expect((await um(`select valor::int v from viagem_fretes where id='${FP}'`)).v).toBe(4000)
})
it('só o atendimento usa a função dele; rota só em viagem aberta', async () => {
  for (const u of [MOT, ADM]) await expect(salva(via(), [fre()], u)).rejects.toThrow('Sem acesso')
  const rota = (v: string) => como(AT, `insert into viagem_rotas (viagem_id,nome,km,minutos,linha,postos) values ('${v}','R',10,10,'abcd','[]') on conflict (viagem_id) do update set km=11`)
  await rota(VP); await rota(VP); await expect(rota(VF)).rejects.toThrow('row-level security')
  expect(Number((await como(AT, 'select preco_diesel() p'))[0].p)).toBe(6); expect((await como(AT, `select usar_rotas('rotas') p`))[0].p).toBe(true)
})
it('só o administrador promove; o promovido passa a ver tudo, e dá para voltar atrás', async () => {
  const salarios = (u: string) => como(u, 'select * from motorista_custos').catch(() => [])
  await como(AT, `update acessos set papel='admin' where email='at@x.com'`).catch(() => []); await como(MOT, `update acessos set papel='admin', motorista_id=null where email='m@x.com'`).catch(() => [])
  await expect(como(AT, `insert into acessos (email,papel,ativo) values ('at@x.com','admin',true) on conflict (email) do update set papel=excluded.papel`)).rejects.toThrow()
  expect((await um(`select string_agg(papel::text, ',' order by email) p from acessos`)).p).toBe('atendimento,admin,motorista'); expect(await salarios(AT)).toHaveLength(0)
  const troca = (p: string) => como(ADM, `insert into acessos (email,papel,motorista_id,ativo) values ('at@x.com','${p}',null,true) on conflict (email) do update set papel=excluded.papel, motorista_id=excluded.motorista_id, ativo=excluded.ativo`)
  await troca('admin'); expect(await como(AT, 'select * from meu_acesso()')).toEqual([{ papel: 'admin', motorista_id: null }]); expect(await salarios(AT)).toHaveLength(1)
  expect(await um(`select quem, antes, depois from auditoria.registro where tabela='acessos' and operacao='alterou' order by id desc limit 1`)).toMatchObject({ quem: ADM, antes: { papel: 'atendimento' }, depois: { papel: 'admin' } })
  await troca('atendimento'); expect(await salarios(AT)).toHaveLength(0)
})
it('acesso desativado perde tudo; o cadastro não mistura atendimento com motorista', async () => {
  await db.exec(`update acessos set ativo=false where email='at@x.com'`); expect(await como(AT, 'select * from viagens')).toHaveLength(0); await expect(salva(via(), [])).rejects.toThrow('Sem acesso')
  await expect(db.exec(`insert into acessos (email,papel,motorista_id) values ('z@x.com','atendimento','${M2}')`)).rejects.toThrow('acessos_check'); await expect(db.exec(`insert into acessos (email,papel) values ('z@x.com','motorista')`)).rejects.toThrow('acessos_check')
})
