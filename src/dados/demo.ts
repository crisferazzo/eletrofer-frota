import { impedeConcluir } from '../dominio/obras'
import { Multa, FORMAS, type Aviso, type Dados, type Frete, type Lancamento, type Papel, type PostoMapa, type RotaViagem, type Sessao, type Viagem } from '../dominio/tipos'
import { daTarde, deEvento, doDia, doPagamento, type Evento, type NovoAviso } from '../dominio/avisos'
import { acertar, valorParcela } from '../dominio/custos'
import { maquinaDo } from '../dominio/pagar'
import { decodifica, distKm, onde, type Alerta, type Ponto } from '../dominio/rota'
import { hoje, vazio, type Api } from './api'
import type { EstadoPush } from './aparelho'
import { anotar, anotarDia, anotarPosto } from './fila'
import { comDeposito } from '../dominio/deposito'
import { ehTrocaDeOleo } from '../dominio/oleo'
import { TABELAS } from '../dominio/auditoria'
import type { GastoObra, MovimentoDeposito, Registro, TrocaOleo } from '../dominio/tipos'
import { comObras } from './obras-demo'
import { ROTAS } from './rotas-demo'

// Dados fictícios. Semente fixa: a demonstração é sempre igual, com datas relativas a hoje.
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
const entre = (a: number, b: number) => a + rnd() * (b - a)
const frete = (viagem_id: string, valor: number, o: Partial<Frete> = {}): Frete => ({ id: 'f' + viagem_id + (o.ordem ?? 0), viagem_id, trecho: null, peso_t: null, valor_t: null, valor, vale_pedagio: 0, forma_pagamento: null, recebido_por: 'empresa', visivel_motorista: false, ordem: 0, ...o })
const dia = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE') }

const plano = (t: string) => t.split(',')[0].trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Ponto a tantos por cento do caminho. */
const noKm = (linha: string, parte: number): Ponto => { const ps = decodifica(linha), alvo = onde(ps, ps[0]).faltaKm * parte; let km = 0; for (let i = 1; i < ps.length; i++) { km += distKm(ps[i - 1], ps[i]); if (km >= alvo) return ps[i] } return ps.at(-1)! }
const guardaRota = (d: Dados, r: RotaViagem) => { d.rotas = d.rotas.filter(x => x.viagem_id !== r.viagem_id).concat({ ...r, postos: [.07, .16, .27, .36, .49, .58, .69, .78, .9].map((k): PostoMapa => ['Posto', ...noKm(r.linha, k)]) }) }

function criar(): Dados {
  const d = vazio(); d.parametros = { dias_operacao_ano: 264, preco_diesel: 6.12, margem_alvo_pct: 15, alerta_pagar: '07:30' }
  const nomes = ['Valdir Souza', 'Marcos Teixeira', 'Edson Prado', 'Jonas Ribeiro', 'Cleber Antunes', 'Rogério Lima']
  const frota: [string, string, number, number, number, number, number, number, number][] = [
    // placa, modelo, ano, eixos, km/l, ipva, seguro, jogo de pneus, manutenção/km
    ['RHA4C21', 'Volvo FH 460', 2021, 5, 2.35, 7800, 24500, 38000, .42], ['BDT7E90', 'Scania R450', 2020, 5, 2.3, 7100, 23800, 38000, .45],
    ['AZK3F15', 'VW Constellation 24.280', 2018, 3, 3.1, 3600, 13200, 19500, .36], ['QJP2B48', 'Mercedes Atego 2430', 2019, 3, 3.25, 3900, 13900, 19500, .34],
    ['MLX9A07', 'Ford Cargo 2429', 2014, 3, 2.75, 1900, 9800, 19500, .62], ['RKD5H33', 'VW Delivery 11.180', 2022, 2, 5.1, 3300, 8900, 9200, .24]]
  nomes.forEach((nome, i) => {
    d.motoristas.push({ id: 'm' + i, nome, telefone: `(41) 5550-01${10 + i}`, cnh_categoria: i < 2 ? 'E' : i < 5 ? 'D' : 'C', cnh_validade: dia([420, 900, 24, 610, -9, 1200][i]), toxicologico_validade: dia([300, 18, 500, 700, 150, 410][i]), ativo: true })
    d.motoristaCustos.push({ motorista_id: 'm' + i, salario_mensal: i === 5 ? 4900 : i < 2 ? 3650 : 2900, encargos_pct: i === 5 ? 0 : 68, comissao_pct: i < 2 ? 4 : 2, diaria: 70, regime: i === 5 ? 'pj' : 'clt' })
    d.acessos.push({ email: `motorista${i + 1}@exemplo.com`, papel: 'motorista', motorista_id: 'm' + i, ativo: true })
  })
  d.acessos.push({ email: 'admin@exemplo.com', papel: 'admin', motorista_id: null, ativo: true }, { email: 'socio@exemplo.com', papel: 'admin', motorista_id: null, ativo: true }, { email: 'atendimento@exemplo.com', papel: 'atendimento', motorista_id: null, ativo: true })
  frota.forEach(([placa, modelo, ano, eixos, kml, ipva, seguro, pneus, man], i) => {
    d.caminhoes.push({ id: 'c' + i, placa, modelo, ano, eixos, km_atual: 0, consumo_kml: kml, altura_m: i < 2 ? 4.2 : 3.6, largura_m: 2.6, comprimento_m: i < 2 ? 18.6 : 10.5, peso_kg: [41500, 41500, 23000, 23000, 23000, 10700][i], ativo: true, cor: ['#c3161c', '#14284f', '#f4f5f6', '#b9bdc2', '#f2b705', '#1c5fc4'][i], carroceria: (['prancha', 'sider', 'guindaste', 'carga_seca', 'basculante', 'bau'] as const)[i], cabine: null, tanque_litros: [900, 900, 720, 720, 720, 400][i], revisao_cada_km: 40000, revisao_ultima_km: null })
    ;([['licenciamento', 40 + i * 47], ['seguro', [96, 21, 200, 140, 5, 260][i]], ['tacografo', 90 + i * 60]] as const).forEach(([tipo, n]) => d.documentos.push({ caminhao_id: 'c' + i, tipo, validade: dia(n) }))
    d.caminhaoCustos.push({ caminhao_id: 'c' + i, ipva_anual: ipva, seguro_anual: seguro, outros_anual: 2400, pneus_valor_jogo: pneus, pneus_vida_km: 95000, manutencao_km: man })
    d.atribuicoes.push({ id: 'a' + i, caminhao_id: 'c' + i, motorista_id: 'm' + i, inicio: dia(-300), fim: null })
  })
  // Quatro caminhões financiados; os dois mais antigos já estão quitados
  const fin: [number, number, number, number, number][] = [[0, 516000, 34, 26, 3], [1, 432000, 45, 3, 12], [3, 273600, 21, 27, 19], [5, 188400, 14, 34, 8]]
  fin.forEach(([i, valor, pagas, faltam, dias]) => d.financiamentos.push({ caminhao_id: 'c' + i, valor_total: valor, parcelas_pagas: pagas, parcelas_restantes: faltam, proximo_vencimento: dia(dias) }))
  const destinos: [string, number, number][] = [['São Paulo, SP', 410, 27], ['Florianópolis, SC', 300, 18], ['Londrina, PR', 380, 62], ['Joinville, SC', 130, 12], ['Porto Alegre, RS', 740, 34], ['Cascavel, PR', 500, 70], ['Campinas, SP', 480, 41], ['Ponta Grossa, PR', 115, 16]]
  const cargas = ['Betoneiras', 'Compressores', 'Geradores', 'Andaimes', 'Ferragens', 'Máquinas de solda']
  ;[['Construtora Horizonte', 30], ['Metalúrgica Sul', 28], ['Rede Ferramax', 14], ['Agro Campos Gerais', 21], ['Loja Pinheiro', 0]].forEach(([nome, prazo], i) => d.clientes.push({ id: 'cl' + i, nome: nome as string, telefone: `(41) 5550-02${10 + i}`, prazo_dias: prazo as number, ativo: true, documento: ['11222333000181', '11444777000161', '34028316000103', '52998224725', null][i] }))
  const add = (o: Partial<Lancamento>) => d.lancamentos.push({ id: 'l' + d.lancamentos.length, viagem_id: null, litros: null, km: null, tanque_cheio: false, descricao: null, comprovante: null, pago_por: o.tipo === 'pedagio' || o.tipo === 'outros' ? 'motorista' : 'empresa', vencimento: null, ...o } as Lancamento)
  const servicos: [string, number | null][] = [['Troca de óleo e filtros', null], ['Revisão preventiva', null], ['Freios', 120], ['Suspensão', 240], ['Alternador e bateria', 365], ['Câmbio', 365], ['Carburador', 365], ['Embreagem', 365], ['Motor', 365]]
  servicos.forEach(([nome, retorno_dias], i) => d.servicos.push({ id: 's' + i, nome, retorno_dias, ativo: true, conta_revisao: i === 1 }))
  ;['Oficina Boa Vista', 'Mecânica do Tião', 'Auto Elétrica Central', 'Freios Paraná'].forEach((nome, i) => d.prestadores.push({ id: 'p' + i, nome, ativo: true }))
  const mec = (i: number, quando: number, valor: number, servico: number, prestador: number, km: number, descricao: string | null = null) => add({ caminhao_id: 'c' + i, motorista_id: 'm' + i, tipo: 'mecanica', data: dia(quando), valor, km, descricao, servico_id: 's' + servico, prestador_id: 'p' + prestador })
  let n = 100
  d.caminhoes.forEach((c, i) => {
    let km = [312400, 398100, 274900, 221300, 688200, 96400][i]
    const fi = d.financiamentos.find(f => f.caminhao_id === c.id), parcela = fi ? valorParcela(fi) : 0
    const real = c.consumo_kml * [1.02, .98, .99, 1.03, .86, 1][i]
    add({ caminhao_id: c.id, motorista_id: 'm' + i, tipo: 'combustivel', data: dia(-66), valor: 1800, litros: 300, km, tanque_cheio: true, descricao: 'Posto da base' })
    for (let t = -62 + i; t < -3; t += Math.round(entre(3, 5.4))) {
      const [destino, dist, ped] = destinos[Math.floor(rnd() * destinos.length)]
      const rodado = Math.round(dist * 2 * entre(1, 1.05)), dias = dist > 350 ? 3 : 2
      const custo = rodado / real * 6.1 + ped * c.eixos * 2 + dias * (parcela * 12 / 264 + (i < 2 ? 470 : 360)) + rodado * [.82, .85, .56, .54, .82, .34][i]
      const v: Viagem = { id: 'v' + n, numero: n++, caminhao_id: c.id, motorista_id: 'm' + i, origem: 'Curitiba, PR', destino, carga: cargas[Math.floor(rnd() * 6)], status: 'concluida', data_saida: dia(t), data_chegada: dia(t + dias - 1), dias_previstos: dias, km_previsto: dist, km_vazio: dist, pedagio_previsto: ped * c.eixos * 2, km_inicial: km, km_final: km += rodado }
      d.viagens.push(v)
      const valor = Math.round(custo * (i === 4 ? entre(.84, 1.12) : entre(.98, 1.45)) / 50) * 50
      // Cada cliente tem um jeito de pagar: a construtora e o agro atrasam, a loja paga na chegada
      const cl = (n * 7 + i) % 5, venceEm = t + dias - 1 + d.clientes[cl].prazo_dias!, atraso = [9, 0, 2, 16, 0][cl] + n % 3, pagou = venceEm + atraso <= 0
      d.fretes.push(frete(v.id, valor, { forma_pagamento: FORMAS[n % 4][0], cliente_id: 'cl' + cl, recebido: pagou ? valor : 0, recebido_em: pagou ? dia(venceEm + atraso) : null }))
      if (t < -12) d.acertos.push({ viagem_id: v.id, motorista_id: 'm' + i, comissao: 0, diarias: 0, gastos: 0, adiantado: 0, recebido: 0, saldo: 0, fechado_em: dia(t + dias) + 'T15:00:00Z', pago_em: dia(t + dias), forma_pagamento: 'pix', respondido_em: dia(t + dias) + 'T18:00:00Z', concorda: true, motivo: null })
      const litros = Math.round(rodado / real), preco = entre(5.95, 6.25)
      add({ caminhao_id: c.id, motorista_id: 'm' + i, viagem_id: v.id, tipo: 'combustivel', data: v.data_chegada!, valor: Math.round(litros * preco * 100) / 100, litros, km, tanque_cheio: true, descricao: 'Posto BR-376' })
      add({ caminhao_id: c.id, motorista_id: 'm' + i, viagem_id: v.id, tipo: 'pedagio', data: v.data_saida, valor: Math.round(ped * c.eixos * 2 * entre(.97, 1.06) * 100) / 100, descricao: 'Praças ida e volta' })
    }
    c.km_atual = km; c.revisao_ultima_km = km - [12000, 39300, 22000, 31000, 8000, 17000][i]
    if (i !== 5) mec(i, -20 - i, [1450, 2100, 890, 640, 5380][i], [0, 2, 4, 0, 5][i], [1, 3, 2, 1, 1][i], km - 4200)
    if (i === 1 || i === 4) add({ caminhao_id: c.id, motorista_id: 'm' + i, tipo: 'pneus', data: dia(-33), valor: 4200, descricao: '2 pneus dianteiros' })
  })
  // Serviços antigos: o câmbio do Ford voltou; o alternador do Volvo e o carburador do Atego servem para testar o alerta
  mec(4, -96, 4200, 5, 0, 679800); mec(0, -75, 1980, 4, 2, 311700); mec(3, -140, 760, 6, 0, 214900); mec(1, -210, 3900, 7, 1, 371200); mec(5, -120, 1150, 2, 3, 91000)
  d.oficina = d.lancamentos.filter(l => l.prestador_id).map(l => ({ id: l.id, caminhao_id: l.caminhao_id!, prestador_id: l.prestador_id!, servico_id: l.servico_id!, data: l.data, km: l.km }))
  const nova = (i: number, st: Viagem['status'], x: number, saida: number, dias: number, valor: number, carga: string) => {
    const [destino, dist, ped] = destinos[x], c = d.caminhoes[i]
    d.viagens.push({ id: 'v' + n, numero: n, caminhao_id: c.id, motorista_id: 'm' + i, origem: 'Curitiba, PR', destino, carga, status: st, data_saida: dia(saida), data_chegada: null, dias_previstos: dias, km_previsto: dist, km_vazio: dist, pedagio_previsto: ped * c.eixos * 2, km_inicial: st === 'em_andamento' ? c.km_atual : null, km_final: null })
    d.fretes.push(frete('v' + n++, valor, { forma_pagamento: st === 'planejada' ? null : 'pix', cliente_id: 'cl' + x % 5 }))
  }
  nova(0, 'em_andamento', 0, -1, 3, 8400, 'Geradores'); nova(0, 'planejada', 4, 4, 4, 12900, 'Compressores')
  // A viagem em andamento do primeiro motorista mostra a ficha completa: três fretes (um com valor liberado), adiantamento, gasto e compra a prazo
  const at = d.viagens.find(v => v.status === 'em_andamento')!
  d.fretes = d.fretes.filter(f => f.viagem_id !== at.id).concat(
    frete(at.id, 4600, { trecho: 'Curitiba → São Paulo', peso_t: 23, valor_t: 200, vale_pedagio: 180, forma_pagamento: 'pix', visivel_motorista: true, cliente_id: 'cl1', vencimento: dia(9) }),
    frete(at.id, 2560, { trecho: 'São Paulo → Registro', peso_t: 16, valor_t: 160, forma_pagamento: 'cheque', ordem: 1, cliente_id: 'cl0', vencimento: dia(26) }),
    frete(at.id, 1240, { trecho: 'Registro → Curitiba', forma_pagamento: 'dinheiro', recebido_por: 'motorista', visivel_motorista: true, ordem: 2 }))
  d.adiantamentos.push({ id: 'ad1', viagem_id: at.id, data: at.data_saida, valor: 800, forma_pagamento: 'pix' })
  add({ caminhao_id: at.caminhao_id, motorista_id: at.motorista_id, viagem_id: at.id, tipo: 'pedagio', data: at.data_saida, valor: 142.6, descricao: 'BR-116' })
  add({ caminhao_id: at.caminhao_id, motorista_id: at.motorista_id, viagem_id: at.id, tipo: 'combustivel', data: at.data_saida, valor: 612, litros: 100, km: at.km_inicial, tanque_cheio: false, descricao: 'Posto BR-376', vencimento: dia(12) })
  nova(2, 'em_andamento', 1, 0, 2, 2700, 'Andaimes'); nova(4, 'planejada', 5, 2, 3, 4300, 'Betoneiras')
  // Os acertos antigos saem da mesma conta que o app faz; o mais recente do primeiro motorista espera a confirmação dele
  for (const a of d.acertos) { const v = d.viagens.find(x => x.id === a.viagem_id)!, { comissaoPct, ...c } = acertar(v, d); Object.assign(a, c, { comissao_pct: comissaoPct }) }
  const ult = d.viagens.filter(v => v.motorista_id === 'm0' && v.status === 'concluida').at(-1)!, { comissaoPct, ...ca } = acertar(ult, d)
  d.acertos = d.acertos.filter(a => a.viagem_id !== ult.id).concat({ viagem_id: ult.id, motorista_id: 'm0', ...ca, comissao_pct: comissaoPct, fechado_em: new Date(Date.now() - 5e6).toISOString(), pago_em: null, forma_pagamento: null, respondido_em: null, concorda: null, motivo: null })
  // Contas a prazo da oficina e um abastecimento digitado duas vezes, para mostrar o alerta
  add({ caminhao_id: 'c4', motorista_id: 'm4', tipo: 'mecanica', data: dia(-31), valor: 1280, descricao: 'Mecânica do Tião', vencimento: dia(-1), servico_id: 's3', prestador_id: 'p1' })
  add({ caminhao_id: 'c1', motorista_id: 'm1', tipo: 'pneus', data: dia(-24), valor: 3150, descricao: 'Pneus, 2ª de 2', vencimento: dia(6) })
  const dup = d.lancamentos.filter(l => l.caminhao_id === 'c2' && l.tipo === 'combustivel').at(-1)!
  add({ caminhao_id: 'c2', motorista_id: 'm2', tipo: 'combustivel', data: dup.data, valor: dup.valor, litros: dup.litros, km: dup.km, descricao: dup.descricao })
  // Postos fictícios em pontos reais das rotas. O caminhão da viagem em andamento saiu com menos de meio tanque.
  const postos: [string, string, number, number, number, number][] = [['Posto da base', 'São Paulo, SP', .004, 6.12, 5, 14], ['Posto Serra Verde', 'São Paulo, SP', .2, 6.34, 9, 4], ['Auto Posto Ribeira', 'São Paulo, SP', .43, 5.79, 3, 7], ['Posto Três Irmãos', 'São Paulo, SP', .74, 6.49, 12, 2], ['Posto Boa Parada', 'São Paulo, SP', .93, 5.69, 6, 3], ['Posto Beira Mar', 'Florianópolis, SC', .55, 5.95, 4, 5], ['Posto do Planalto', 'Londrina, PR', .5, 5.88, 8, 3], ['Posto Campos Novos', 'Ponta Grossa, PR', .6, 6.05, 60, 1]]
  postos.forEach(([nome, destino, parte, preco, ha, n], i) => { const [lat, lon] = noKm(ROTAS[destino][0][2], parte); d.postos.push({ id: 'po' + i, nome, lat, lon, ativo: true, preco, em: dia(-ha), n }) })
  d.lancamentos.filter(l => l.tipo === 'combustivel').forEach((l, i) => { l.posto_id = ['po0', 'po2', 'po0', 'po1', 'po5'][i % 5]; l.descricao = d.postos.find(p => p.id === l.posto_id)!.nome })
  for (const v of d.viagens) if (v.status === 'em_andamento') { const [km, minutos, linha, vias] = ROTAS[v.destino][0]; guardaRota(d, { viagem_id: v.id, nome: `Principal, ${vias}`, km, minutos, tem_pedagio: true, linha }) }
  Object.assign(d.caminhoes[0], { medidor_km: d.caminhoes[0].km_atual, medidor_litros: 260, medidor_em: new Date().toISOString() })
  comObras(d, dia)
  comDepositos(d)
  comPagamentos(d)
  d.propostas = [{ id: 'proposta-exemplo', cliente_id: d.clientes[0]?.id ?? null, caminhao_id: d.caminhoes[2]?.id ?? null, origem: 'Curitiba, PR', destino: 'Joinville, SC', frete: 2900, valida_ate: dia(5), viagem_id: null, criada_em: new Date().toISOString(), dados: { carga: 'Estruturas metálicas', saida: dia(3), prazo: 20, forma: 'pix', vale: 0, dias: 1, km: 132, vazio: 132, pedagio: 0, piso_falta: 0 } }]
  return d
}
/** Forma de pagamento em cada gasto, contas para hoje e para os próximos dias, e um feriado da cidade. */
function comPagamentos(d: Dados) {
  const novo = (id: string, caminhao: number, tipo: Lancamento['tipo'], valor: number, compra: number, vence: number, descricao: string, forma: Lancamento['forma'], dados_pagamento: string | null = null) => d.lancamentos.push({ id, caminhao_id: 'c' + caminhao, motorista_id: null, viagem_id: null, tipo, data: dia(compra), valor, litros: null, km: null, tanque_cheio: false, descricao, comprovante: null, pago_por: 'empresa', vencimento: dia(vence), pago_em: null, forma, dados_pagamento })
  novo('pg1', 0, 'seguro', 2041.67, -25, 0, 'Seguro da frota, parcela 3 de 12', 'boleto', '00190.00009 01234.567891 23456.789012 3 99990000204167'); novo('pg2', 3, 'pneus', 2600, -30, 0, 'Pneus Exemplo, 2 pneus', 'cheque', 'Cheque 000482')
  novo('pg3', 2, 'mecanica', 780, -8, 0, 'Freios Paraná', 'pix', 'financeiro@exemplo.com'); novo('pg4', 1, 'multa', 195.23, -12, 3, 'Multa por excesso de velocidade', 'boleto'); novo('pg5', 5, 'ipva', 1100, -5, 18, 'IPVA, cota 1 de 3', 'pix')
  d.obraGastos.push({ id: 'pg6', obra_maquina_id: null, maquina_id: 'q1', motorista_id: null, tipo: 'seguro', data: dia(-20), valor: 640, litros: null, horimetro: null, descricao: 'Seguro da máquina, parcela 2 de 10', comprovante: null, pago_por: 'empresa', vencimento: dia(2), pago_em: null, forma: 'boleto', dados_pagamento: null })
  const multa = (id: string, v: Partial<Multa>) => d.multas.push({ id, caminhao_id: 'c1', motorista_id: 'm1', viagem_id: null, tipo: 'transito', auto: null, orgao: 'PRF', descricao: '', data: dia(-20), hora: null, local: null, valor: 195.23, expedida_em: null, indicar_ate: null, defesa_ate: null, indicacao: null, defesa: null, cancelada_em: null, lancamento_id: null, obs: null, ...v })
  const velha = d.viagens.filter(v => v.status === 'concluida' && v.data_saida <= dia(-14)).at(-1)!, pesada = d.viagens.filter(v => v.status === 'concluida' && v.data_saida <= dia(-40)).at(-1)!
  multa('mu1', { caminhao_id: velha.caminhao_id, motorista_id: velha.motorista_id, viagem_id: velha.id, auto: 'EX00012345', descricao: 'Velocidade até 20% acima da máxima', data: velha.data_saida, hora: '14:32', local: 'BR-376, km 214', valor: 130.16, expedida_em: dia(-6), indicar_ate: dia(9), defesa_ate: dia(24) })
  multa('mu2', { auto: 'EX00009871', descricao: 'Excesso de velocidade', data: dia(-12), expedida_em: dia(-12), indicacao: 'feita', defesa: 'dispensada', lancamento_id: 'pg4' })
  multa('mu3', { caminhao_id: pesada.caminhao_id, motorista_id: pesada.motorista_id, viagem_id: pesada.id, auto: 'EX00007120', orgao: 'DER', descricao: 'Avançar o sinal vermelho', data: pesada.data_saida, valor: 293.47, expedida_em: dia(-32), indicar_ate: dia(-2), defesa_ate: dia(-2), indicacao: 'feita', defesa: 'feita' })
  for (const l of d.lancamentos) l.forma ??= l.vencimento ? 'boleto' : l.pago_por === 'motorista' ? l.tipo === 'pedagio' ? 'dinheiro' : 'pix' : l.tipo === 'combustivel' ? 'cartao' : 'pix'
  for (const g of d.obraGastos) g.forma ??= g.pago_por === 'motorista' ? 'dinheiro' : 'pix'
  for (const c of d.compras) c.forma ??= 'boleto'
  d.feriados = [{ id: 'fe1', data: `${hoje().slice(0, 4)}-09-08`, nome: 'Nossa Senhora da Luz dos Pinhais', anual: true }]
}
/** Dois tanques próprios. No S500, um abastecimento ficou sem registro: a bomba denuncia. */
function comDepositos(d: Dados) {
  const em = (n: number, h: number) => new Date(`${dia(n)}T${String(h).padStart(2, '0')}:20:00`).toISOString(), mov = (o: Partial<MovimentoDeposito>) => d.movimentos.push({ id: 'md' + d.movimentos.length, deposito_id: 'd4', tipo: 'saida', em: '', litros: 0, caminhao_id: null, maquina_id: null, motorista_id: null, km: null, horimetro: null, tanque_cheio: false, bomba: null, foto: null, ...o })
  d.depositos = [{ id: 'd4', nome: 'Depósito 4', produto: 's10', capacidade: 10000, minimo_litros: 2000, saldo_inicial: 4200, bomba_inicial: 128450, saldo_em: em(-31, 6), ativo: true }, { id: 'd2', nome: 'Depósito 2', produto: 's500', capacidade: 8000, minimo_litros: 1500, saldo_inicial: 5100, bomba_inicial: 96310, saldo_em: em(-31, 6), ativo: true }]
  const bomba: Record<string, number> = { d4: 128450, d2: 96310 }
  const sai = (dep: string, n: number, h: number, litros: number, o: Partial<MovimentoDeposito>, some = 0) => { bomba[dep] += litros + some; mov({ deposito_id: dep, em: em(n, h), litros, bomba: bomba[dep], ...o }) }
  const cam = (i: number, atras: number) => ({ caminhao_id: 'c' + i, motorista_id: 'm' + i, km: d.caminhoes[i].km_atual - atras }), maq = (i: number, item: string, m: string, atras: number) => ({ maquina_id: 'q' + i, obra_maquina_id: item, motorista_id: m, horimetro: d.maquinas[i].horimetro - atras })
  sai('d4', -28, 7, 310, cam(1, 5200)); sai('d4', -24, 6, 280, cam(3, 4300)); sai('d2', -26, 7, 420, cam(4, 4900)); sai('d2', -21, 8, 380, cam(2, 3600))
  mov({ deposito_id: 'd4', tipo: 'entrada', em: em(-20, 14), litros: 5000, fornecedor: 'Distribuidora Exemplo', nota: '48213' }); d.compras.push({ movimento_id: d.movimentos.at(-1)!.id, valor: 28950, vencimento: dia(8), pago_em: null })
  sai('d4', -17, 6, 520, cam(1, 3300)); sai('d4', -12, 7, 610, cam(3, 2500)); sai('d2', -14, 7, 460, cam(4, 2600), 85); sai('d2', -9, 17, 230, maq(1, 'i2', 'm6', 45)); sai('d2', -7, 6, 540, cam(2, 1500)); sai('d2', -6, 17, 260, maq(2, 'i3', 'm7', 17))
  sai('d4', -5, 6, 480, cam(1, 900)); sai('d4', -2, 7, 390, cam(3, 420)); sai('d2', -3, 6, 510, cam(4, 700)); sai('d2', -1, 17, 210, maq(1, 'i2', 'm6', 4))
  // Trocas de óleo: intervalo de cada um e a última feita antes do app
  const km = (i: number) => d.caminhoes[i].km_atual, mil = (n: number) => Math.round(n / 100) * 100
  d.caminhoes.forEach((c, i) => { c.oleo = { motor: { cada: 25000, ultima: mil(km(i) - [24400, 14000, 26100, 9000, 21000, 12000][i]), em: dia(-90) }, caixa: { cada: 80000, ultima: mil(km(i) - [52000, 79500, 31000, 40000, 66000, 20000][i]), em: dia(-260) }, ...(i < 4 ? { diferencial: { cada: 80000, ultima: mil(km(i) - [52000, 41000, 31000, 40000][i]), em: dia(-260) } } : {}) } })
  d.maquinas.forEach((m, i) => { if (!m.rascunho && i < 4) m.oleo = { motor: { cada: 250, ultima: Math.round(m.horimetro - [231, 120, 262, 60][i]), em: dia(-60) }, caixa: { cada: 1000, ultima: Math.round(m.horimetro - 400), em: dia(-200) } } })
  const oleo = d.lancamentos.filter(l => l.tipo === 'mecanica' && ehTrocaDeOleo(d.servicos.find(s => s.id === l.servico_id)?.nome)); oleo.forEach((l, i) => { l.oleos = i % 2 ? ['motor'] : ['motor', 'diferencial'] })
  const at = d.viagens.find(v => v.status === 'em_andamento')!, junto = { caminhao_id: at.caminhao_id, motorista_id: at.motorista_id, viagem_id: at.id, litros: null, km: null, tanque_cheio: false, comprovante: null, vencimento: null, pago_por: 'motorista' as const, data: at.data_saida }
  d.lancamentos.push({ ...junto, id: 'lx1', tipo: 'alimentacao', valor: 48.9, descricao: 'Almoço' }, { ...junto, id: 'lx2', tipo: 'arla', valor: 96, descricao: '20 litros' }, { ...junto, id: 'lx3', tipo: 'descarga', valor: 120, descricao: null })
}
const trocasDe = (d: Dados): TrocaOleo[] => [...d.lancamentos.filter(l => l.oleos?.length).map(l => ({ id: l.id, caminhao_id: l.caminhao_id, maquina_id: null, oleos: l.oleos!, data: l.data, marca: l.km })), ...d.obraGastos.filter(g => g.oleos?.length).map(g => ({ id: g.id, caminhao_id: null, maquina_id: maquinaDo(d, g)?.id ?? null, oleos: g.oleos!, data: g.data, marca: g.horimetro }))]
const gastosDe = (d: Dados) => d.viagens.map(v => { const xs = [...d.lancamentos, ...d.movimentos.map(m => ({ viagem_id: m.viagem_id, data: m.em.slice(0, 10) }))].filter(l => l.viagem_id === v.id).map(l => l.data).sort(); return { viagem_id: v.id, n: xs.length, ultimo: xs.at(-1) ?? null } })

/* Auditoria de exemplo: em vez de um banco, compara os dados antes e depois de cada ação. Vale até fechar a página. */
const LISTAS: [keyof Dados, string, string[]][] = [['multas', 'multas', ['id']], ['notas', 'notas_fiscais', ['id']], ['feriados', 'feriados', ['id']], ['viagens', 'viagens', ['id']], ['fretes', 'viagem_fretes', ['id']], ['lancamentos', 'lancamentos', ['id']], ['adiantamentos', 'adiantamentos', ['id']], ['acertos', 'acertos', ['viagem_id']], ['motoristas', 'motoristas', ['id']], ['motoristaCustos', 'motorista_custos', ['motorista_id']], ['caminhoes', 'caminhoes', ['id']], ['clientes', 'clientes', ['id']], ['acessos', 'acessos', ['email']], ['obras', 'obras', ['id']], ['obraHoras', 'obra_horas', ['id']], ['obraGastos', 'obra_gastos', ['id']], ['maquinas', 'maquinas', ['id']], ['medicoes', 'medicoes', ['id']], ['depositos', 'depositos', ['id']], ['movimentos', 'deposito_movimentos', ['id']], ['compras', 'deposito_compras', ['movimento_id']], ['documentos', 'documentos', ['caminhao_id', 'tipo']], ['postos', 'postos', ['id']], ['prestadores', 'prestadores', ['id']]]
const registros: Registro[] = []
const quemE = () => sessao?.nome ?? dados.motoristas.find(m => m.id === sessao?.motorista_id)?.nome ?? null
function registrar(tabela: string, operacao: Registro['operacao'], chave: string | null, antes: Registro['antes'], depois: Registro['depois'], o: Partial<Registro> = {}) {
  const n = registros.length + 1; registros.push({ id: n, n, em: new Date().toISOString(), quem: sessao?.userId ?? null, nome: quemE(), papel: sessao?.papel ?? null, origem: 'app', tabela, operacao, chave, antes, depois, ...o })
}
function historico() {
  if (registros.length) return
  const ha = (h: number) => new Date(Date.now() - h * 36e5).toISOString(), at = dados.viagens.find(v => v.status === 'em_andamento'), l = dados.lancamentos.find(x => x.viagem_id === at?.id), f = dados.fretes.find(x => x.viagem_id === at?.id), m0 = dados.motoristas[0]?.nome ?? null
  for (const t of Object.keys(TABELAS).slice(0, 3)) registrar(t, 'incluiu', null, null, { linhas: 120 }, { em: ha(80), quem: null, nome: null, papel: null, origem: 'instalação' })
  const paula = { quem: 'atendimento', nome: 'Paula Nogueira', papel: 'atendimento' }, marina = { quem: 'admin', nome: 'Marina Duarte', papel: 'admin' }
  if (at && l && f) { registrar('viagens', 'incluiu', at.id, null, { destino: at.destino, motorista_id: at.motorista_id, caminhao_id: at.caminhao_id, data_saida: at.data_saida }, { em: ha(52), ...paula }); registrar('viagem_fretes', 'alterou', f.id, { comissao_pct: null }, { comissao_pct: 3.5 }, { em: ha(50), ...marina }); registrar('viagens', 'alterou', at.id, { status: 'planejada', km_inicial: null }, { status: 'em_andamento', km_inicial: at.km_inicial }, { em: ha(26), quem: 'motorista', nome: m0, papel: 'motorista' }); registrar('lancamentos', 'incluiu', l.id, null, { tipo: l.tipo, valor: l.valor, data: l.data, caminhao_id: l.caminhao_id }, { em: ha(20), quem: 'motorista', nome: m0, papel: 'motorista' }) }
  registrar('acessos', 'entrou', 'admin@exemplo.com', null, null, { em: ha(1), ...marina })
}
function comparar(a: Dados, b: Dados) {
  for (const [lista, tabela, chaves] of LISTAS) {
    const k = (x: any) => chaves.map(c => x[c]).join(','), x = new Map((a[lista] as any[]).map(y => [k(y), y])), y = new Map((b[lista] as any[]).map(z => [k(z), z]))
    for (const [id, v] of y) { const w = x.get(id); if (!w) registrar(tabela, 'incluiu', id, null, v); else { const muda = Object.keys({ ...w, ...v }).filter(c => JSON.stringify(w[c]) !== JSON.stringify(v[c])); if (muda.length) registrar(tabela, 'alterou', id, Object.fromEntries(muda.map(c => [c, w[c] ?? null])), Object.fromEntries(muda.map(c => [c, v[c] ?? null]))) } }
    for (const [id, v] of x) if (!y.has(id)) registrar(tabela, 'apagou', id, v, null)
  }
}
const CH = 'frota-demo19-' + hoje()
let dados: Dados = (() => { try { const x = sessionStorage.getItem(CH); if (x) return JSON.parse(x) } catch { /* sem armazenamento */ } return criar() })()
let sessao: Sessao | null = null
// Avisos de cada pessoa, com as mesmas regras do servidor
const caixa = new Map<string, Aviso[]>(), calados = new Map<string, string[]>()
const guias = new Set<string>() // o guia abre uma vez por pessoa, a cada abertura da demonstração
let push: EstadoPush = 'desligado'
function avisosDe(q: Sessao): Aviso[] {
  if (caixa.has(q.userId)) return caixa.get(q.userId)!
  if (!dados.viagens.length) return []
  const dia_ = { ...comDeposito(dados), trocas: trocasDe(dados), gastosDe: gastosDe(dados) }
  const at = dados.viagens.find(v => v.status === 'em_andamento')!, ult = dados.viagens.filter(v => v.status === 'concluida').sort((a, b) => b.data_chegada!.localeCompare(a.data_chegada!)), pior = dados.lancamentos.filter(l => l.tipo === 'mecanica').sort((a, b) => b.data.localeCompare(a.data))
  const ev = (tipo: Evento['tipo'], ref: string): Evento => ({ id: 0, tipo, ref, motorista_id: 'm0', autor: null })
  const xs: NovoAviso[] = q.papel === 'admin'
    ? doPagamento(dia_, hoje()).concat([ev('viagem_iniciada', at.id), ev('viagem_concluida', ult[0].id), ev('viagem_concluida', ult[1].id), ev('gasto', pior[0].id)].flatMap(e => deEvento(e, dia_)).concat(doDia(dia_, hoje()))).filter(a => a.para === 'admins')
    : q.papel === 'atendimento' ? [ev('viagem_iniciada', at.id), ev('viagem_concluida', ult[0].id), ev('viagem_concluida', ult[1].id)].flatMap(e => deEvento(e, dia_)).concat(doDia(dia_, hoje()), daTarde(dia_, hoje())).filter(a => a.para === 'atendimento')
    : [ev('acerto', dados.acertos.find(a => a.motorista_id === 'm0' && a.concorda == null)?.viagem_id ?? ''), ev('frete_liberado', dados.fretes.find(f => f.visivel_motorista)!.id), ev('adiantamento', 'ad1'), ev('viagem_nova', dados.viagens.find(v => v.status === 'planejada')!.id)].flatMap(e => deEvento(e, dia_)).concat(doDia(dia_, hoje()), daTarde(dia_, hoje())).filter(a => a.para === q.motorista_id)
  const r = xs.map((a, i) => ({ id: 'av' + i, chave: a.chave, titulo: a.titulo, corpo: a.corpo, link: a.link, criado_em: new Date(Date.now() - (i * 47 + 3) * 6e4 * (1 + i / 3)).toISOString(), lido_em: i < 3 ? null : hoje() }))
  caixa.set(q.userId, r)
  return r
}
const ouvintes = new Set<() => void>()
/** Modo de demonstração dentro do app: entra direto, sem o guia. Ao ligar, os exemplos voltam ao começo. */
export async function comecar(papel: Papel, novos: boolean) {
  guias.add('admin').add('atendimento').add('motorista').add('operador')
  if (novos) { s = 7; dados = criar(); caixa.clear(); calados.clear(); await muda(() => {}) }
  await api.entrarDemo!(papel)
}
const muda = async (f: () => void) => { historico(); const antes = structuredClone(dados); f(); comparar(antes, dados); try { sessionStorage.setItem(CH, JSON.stringify(dados)) } catch { /* segue em memória */ } }
const por = <T,>(a: T[], x: T, igual: (y: T) => boolean) => { const i = a.findIndex(igual); if (i < 0) a.unshift(x); else a[i] = x }
const fotos = new Map<string, string>()

/** Dia que já foi cobrado não muda. */
const soltos = (ids: string[]) => { if (dados.obraHoras.some(h => ids.includes(h.id) && h.medicao_id)) throw new Error('Este dia já está em uma medição. Reabra a medição para corrigir.') }
export const api: Api = {
  demo: true,
  async sessao() { return sessao },
  aoMudarSessao(f) { ouvintes.add(f); return () => ouvintes.delete(f) },
  async entrarGoogle() { await api.entrarDemo!('admin') },
  async enviarCodigo() { /* nenhum e-mail é enviado na demonstração */ },
  async validarCodigo() { await api.entrarDemo!('motorista') },
  async entrarDemo(papel) {
    if (papel === 'operador') sessao = { papel: 'motorista', motorista_id: 'm6', email: 'operador@exemplo.com', userId: papel }
    else sessao = { papel, motorista_id: papel === 'motorista' ? 'm0' : null, email: papel === 'motorista' ? 'motorista1@exemplo.com' : papel + '@exemplo.com', userId: papel, nome: { admin: 'Marina Duarte', atendimento: 'Paula Nogueira', motorista: undefined }[papel] }
    ouvintes.forEach(f => f())
  },
  async sair() { sessao = null; ouvintes.forEach(f => f()) },
  async carregar(q) {
    const d = structuredClone(dados); d.trocas = trocasDe(d)
    Object.assign(d, { avisos: structuredClone(avisosDe(q)), avisosOff: calados.get(q.userId) ?? [], guiaVisto: guias.has(q.userId) })
    if (q.papel === 'admin') return comDeposito(d)
    // Mesmo recorte que as regras do banco aplicam ao atendimento e ao motorista
    if (q.papel === 'atendimento') return { ...vazio(), documentos: d.documentos, prestadores: d.prestadores, servicos: d.servicos, postos: d.postos, oficina: d.oficina, trocas: d.trocas, gastosDe: gastosDe(d), acessos: d.acessos.filter(a => a.papel === 'motorista'), depositos: d.depositos, movimentos: d.movimentos, avisos: d.avisos, avisosOff: d.avisosOff, guiaVisto: d.guiaVisto, maquinas: d.maquinas, maquinaValores: d.maquinaValores, obras: d.obras, obraItens: d.obraItens, obraHoras: d.obraHoras, obraAssinaturas: d.obraAssinaturas, rascunhos: d.rascunhos, propostas: d.propostas, motoristas: d.motoristas, caminhoes: d.caminhoes, atribuicoes: d.atribuicoes, viagens: d.viagens, clientes: d.clientes, fretes: d.fretes.map(({ recebido: _r, recebido_em: _e, comissao_pct: _c, ...f }) => f), rotas: d.rotas, parametros: { ...vazio().parametros, preco_diesel: d.parametros.preco_diesel } }
    const m = q.motorista_id, vs = d.viagens.filter(v => v.motorista_id === m), at = d.atribuicoes.filter(a => a.motorista_id === m)
    const meus = new Set(vs.map(v => v.id)), cargas = d.fretes.filter(f => meus.has(f.viagem_id)).map(({ id, viagem_id, trecho, peso_t, visivel_motorista: ve, ...f }) => ({ id, viagem_id, trecho, peso_t, valor: ve ? f.valor : null, valor_t: ve ? f.valor_t : null, forma_pagamento: ve ? f.forma_pagamento : null, vale_pedagio: ve ? f.vale_pedagio : null }))
    const itens = d.obraItens.filter(i => i.motorista_id === m).map(({ valores: _v, ...i }) => i), obras = d.obras.filter(o => o.status !== 'cancelada' && itens.some(i => i.obra_id === o.id))
    return comDeposito({ ...vazio(), depositos: d.depositos.filter(x => x.ativo).map(x => ({ ...x, capacidade: null, minimo_litros: 0, saldo_inicial: null, bomba_inicial: null, saldo_em: null })), movimentos: d.movimentos.filter(x => x.motorista_id === m), maquinas: d.maquinas.filter(x => itens.some(i => i.maquina_id === x.id)), obras, obraItens: itens, obraHoras: d.obraHoras.filter(h => h.motorista_id === m), obraGastos: d.obraGastos.filter(g => g.motorista_id === m), clientes: d.clientes.filter(c => d.obras.some(o => o.cliente_id === c.id && d.obraItens.some(i => i.obra_id === o.id && i.motorista_id === m))).map(c => ({ ...c, prazo_dias: null })), obraAssinaturas: d.obraAssinaturas.filter(a => d.obraHoras.some(h => h.id === a.dia_id && h.motorista_id === m)), postos: d.postos, rotas: d.rotas.filter(r => vs.some(v => v.id === r.viagem_id && (v.status === 'planejada' || v.status === 'em_andamento'))), avisos: d.avisos, avisosOff: d.avisosOff, cargas, guiaVisto: d.guiaVisto, acertos: d.acertos.filter(a => a.motorista_id === m).map(({ frete: _f, comissao_pct: _c, ...a }) => ({ ...a, comissao: 0, diarias: 0, gastos: 0, adiantado: 0, recebido: 0 })), adiantamentos: d.adiantamentos.filter(a => meus.has(a.viagem_id)), prestadores: d.prestadores, servicos: d.servicos, oficina: d.oficina, parametros: { ...vazio().parametros, preco_diesel: d.parametros.preco_diesel }, motoristas: d.motoristas.filter(x => x.id === m), atribuicoes: at, viagens: vs, lancamentos: d.lancamentos.filter(l => l.motorista_id === m), caminhoes: d.caminhoes.filter(c => vs.some(v => v.caminhao_id === c.id) || at.some(a => a.caminhao_id === c.id && !a.fim)) }, true)
  },
  async equipe() { return dados.acessos.filter(a => a.papel !== 'motorista').map(a => ({ email: a.email, nome: { 'admin@exemplo.com': 'Marina Duarte', 'socio@exemplo.com': 'Roberto Duarte', 'atendimento@exemplo.com': 'Paula Nogueira' }[a.email] ?? null, foto: null, entrou: a.email in { 'admin@exemplo.com': 1, 'socio@exemplo.com': 1, 'atendimento@exemplo.com': 1 } })) },
  salvarMotorista: (m, c, email, entra) => muda(() => {
    por(dados.motoristas, m, x => x.id === m.id); if (c) por(dados.motoristaCustos, c, x => x.motorista_id === m.id)
    dados.acessos = dados.acessos.filter(a => a.motorista_id !== m.id); if (email) dados.acessos.push({ email, papel: 'motorista', motorista_id: m.id, ativo: entra })
  }),
  salvarMaquina: (m, valor_hora, reserva_hora) => muda(() => { if (reserva_hora != null) por(dados.maquinaCustos, { maquina_id: m.id, reserva_hora }, x => x.maquina_id === m.id); por(dados.maquinas, { ...dados.maquinas.find(x => x.id === m.id), ...m }, x => x.id === m.id); por(dados.maquinaValores, { maquina_id: m.id, valor_hora }, x => x.maquina_id === m.id) }),
  async salvarObra(o, itens) {
    const usada = (i: string) => dados.obraHoras.some(h => h.obra_maquina_id === i) || dados.obraGastos.some(g => g.obra_maquina_id === i), antes = dados.obraItens.filter(i => i.obra_id === o.id)
    if (antes.some(a => usada(a.id) && !itens.some(i => i.id === a.id && i.maquina_id === a.maquina_id))) throw new Error('Uma das máquinas já tem horas ou gastos nesta obra e não pode sair.')
    if ((o.status === 'concluida' || o.status === 'cancelada') && antes.some(a => dados.obraHoras.some(h => h.obra_maquina_id === a.id && h.final == null))) throw new Error('Há um dia aberto nesta obra. O operador precisa encerrar o horímetro antes.')
    const trava = o.status === 'concluida' && dados.obras.find(x => x.id === o.id)?.status !== 'concluida' && impedeConcluir(dados, o.id); if (trava) throw new Error(trava)
    if (o.status === 'cancelada' && dados.medicoes.some(m => m.obra_id === o.id)) throw new Error('Esta obra já tem medição. Reabra a medição antes de cancelar.')
    if (o.status === 'cancelada' && antes.some(a => dados.obraHoras.some(h => h.obra_maquina_id === a.id))) throw new Error('Esta obra já tem horas registradas. Conclua em vez de cancelar.')
    await muda(() => { por(dados.obras, { ...o, numero: o.numero || Math.max(0, ...dados.obras.map(x => x.numero)) + 1, encerrada_em: o.status === 'concluida' ? o.encerrada_em ?? hoje() : null }, x => x.id === o.id); dados.obraItens = dados.obraItens.filter(i => i.obra_id !== o.id).concat(itens) })
  },
  async salvarDia(h) { soltos([h.id]); await muda(() => anotarDia(dados, h)) },
  async excluirDia(id) { soltos([id]); await muda(() => { dados.obraHoras = dados.obraHoras.filter(h => h.id !== id) }) },
  comecarDia: (h, foto) => muda(() => { anotarDia(dados, h); if (foto && h.foto_inicial) fotos.set(h.foto_inicial, URL.createObjectURL(foto)) }),
  encerrarDia: (h, foto) => muda(() => { anotarDia(dados, h); if (foto && h.foto_final) fotos.set(h.foto_final, URL.createObjectURL(foto)) }),
  assinarDias: (as, foto) => muda(() => { for (const a of as) por(dados.obraAssinaturas, a, x => x.dia_id === a.dia_id); fotos.set(as[0].selfie, URL.createObjectURL(foto)) }),
  completarCliente: (id, documento, telefone) => muda(() => { dados.clientes = dados.clientes.map(c => c.id === id ? { ...c, documento: c.documento || documento, telefone: c.telefone || telefone } : c) }),
  lancarObra: (g, foto) => muda(() => { dados.obraGastos.unshift(g); if (foto && g.comprovante) fotos.set(g.comprovante, URL.createObjectURL(foto)) }),
  excluirGastoObra: id => muda(() => { dados.obraGastos = dados.obraGastos.filter(g => g.id !== id); dados.notas = dados.notas.filter(n => n.obra_gasto_id !== id) }),
  salvarGastoObra: g => muda(() => { por(dados.obraGastos, g, x => x.id === g.id); const m = maquinaDo(dados, g); if (m && g.horimetro && g.horimetro > m.horimetro) m.horimetro = g.horimetro }),
  anexarNota: (n, arquivo) => muda(() => { dados.notas.push({ ...n, criado_em: new Date().toISOString() }); fotos.set(n.arquivo, URL.createObjectURL(arquivo)) }),
  excluirNota: n => muda(() => { dados.notas = dados.notas.filter(x => x.id !== n.id) }),
  async linkNota(n) { return fotos.get(n.arquivo) ?? null },
  async salvarFeriado(f) { if (dados.feriados.some(x => x.data === f.data && x.id !== f.id)) throw new Error('Já existe um feriado nesta data.'); await muda(() => por(dados.feriados, f, x => x.id === f.id)) },
  salvarMulta: m => muda(() => { const igual = (s: string | null) => (s ?? '').toUpperCase(); if (m.auto && dados.multas.some(x => x.id !== m.id && igual(x.auto) === igual(m.auto) && igual(x.orgao) === igual(m.orgao))) throw new Error('Já existe uma multa com esse número de auto.'); por(dados.multas, m, x => x.id === m.id); const l = dados.lancamentos.find(x => x.id === m.lancamento_id); if (l) Object.assign(l, { caminhao_id: m.caminhao_id, viagem_id: m.viagem_id, data: m.data }) }),
  excluirMulta: id => muda(() => { dados.multas = dados.multas.filter(m => m.id !== id); dados.notas = dados.notas.filter(n => n.multa_id !== id) }),
  cobrarMulta: (id, l) => muda(() => { const m = dados.multas.find(x => x.id === id)!; dados.lancamentos.push({ ...l, caminhao_id: m.caminhao_id, motorista_id: null, viagem_id: m.viagem_id, tipo: 'multa', data: m.data, litros: null, km: null, tanque_cheio: false, descricao: `Multa: ${m.descricao}`, comprovante: null, pago_por: 'empresa', pago_em: null }); m.lancamento_id = l.id }),
  excluirFeriado: id => muda(() => { dados.feriados = dados.feriados.filter(f => f.id !== id) }),
  async salvarCaminhao(c, k, f, docs) {
    if (dados.caminhoes.some(x => x.placa === c.placa && x.id !== c.id)) throw new Error('Já existe um caminhão com essa placa.')
    await muda(() => { por(dados.caminhoes, { ...dados.caminhoes.find(x => x.id === c.id), ...c }, x => x.id === c.id); if (k) { por(dados.caminhaoCustos, k, x => x.caminhao_id === c.id); dados.financiamentos = dados.financiamentos.filter(x => x.caminhao_id !== c.id); if (f) dados.financiamentos.push(f) }
      dados.documentos = dados.documentos.filter(x => x.caminhao_id !== c.id).concat(docs) })
  },
  atribuir: (c, m) => muda(() => {
    if (dados.atribuicoes.some(a => a.caminhao_id === c && a.motorista_id === m && !a.fim)) return
    dados.atribuicoes.forEach(a => { if (!a.fim && a.caminhao_id === c) a.fim = hoje() })
    if (m) dados.atribuicoes.push({ id: crypto.randomUUID(), caminhao_id: c, motorista_id: m, inicio: hoje(), fim: null })
  }),
  salvarViagem: (v, fretes, rota) => muda(() => {
    const a = dados.viagens.find(x => x.id === v.id); if (a && (a.origem !== v.origem || a.destino !== v.destino || a.caminhao_id !== v.caminhao_id)) dados.rotas = dados.rotas.filter(x => x.viagem_id !== v.id)
    if (rota) guardaRota(dados, rota)
    if (!v.numero) v = { ...v, numero: Math.max(0, ...dados.viagens.map(x => x.numero)) + 1 }
    const antes = new Map(dados.fretes.map(f => [f.id, f]))
    por(dados.viagens, v, x => x.id === v.id); dados.fretes = dados.fretes.filter(f => f.viagem_id !== v.id)
    dados.fretes.push(...fretes.map(f => ({ ...f, comissao_pct: sessao?.papel === 'admin' ? f.comissao_pct ?? null : antes.get(f.id)?.comissao_pct ?? null, recebido: antes.get(f.id)?.recebido ?? 0, recebido_em: antes.get(f.id)?.recebido_em ?? null })))
  }),
  mostrarFrete: (id, visivel_motorista) => muda(() => { Object.assign(dados.fretes.find(f => f.id === id)!, { visivel_motorista }) }),
  salvarOleo: (tipo, id, oleo) => muda(() => { Object.assign((tipo === 'caminhao' ? dados.caminhoes : dados.maquinas).find(x => x.id === id)!, { oleo }) }),
  salvarDeposito: x => muda(() => por(dados.depositos, x, y => y.id === x.id)),
  abastecerDeposito: (m, foto) => muda(() => {
    dados.movimentos.push(m); if (foto && m.foto) fotos.set(m.foto, URL.createObjectURL(foto))
    const c = dados.caminhoes.find(x => x.id === m.caminhao_id), q = dados.maquinas.find(x => x.id === m.maquina_id)
    if (c && m.km && m.km > c.km_atual && m.km - c.km_atual < 10000) c.km_atual = m.km
    if (q && m.horimetro && m.horimetro > q.horimetro) q.horimetro = m.horimetro
  }),
  receberDiesel: (m, compra) => muda(() => { dados.movimentos.push(m); if (compra) dados.compras.push(compra) }),
  salvarMovimento: m => muda(() => por(dados.movimentos, m, x => x.id === m.id)),
  excluirMovimento: id => muda(() => { dados.movimentos = dados.movimentos.filter(x => x.id !== id); dados.compras = dados.compras.filter(x => x.movimento_id !== id); dados.notas = dados.notas.filter(n => n.movimento_id !== id) }),
  salvarCompra: c => muda(() => por(dados.compras, c, x => x.movimento_id === c.movimento_id)),
  async auditoria(f) {
    historico(); const dia_ = (s: string) => new Date(s).toLocaleDateString('sv-SE')
    return registros.filter(r => (!f.antes || r.id < f.antes) && (!f.quem || r.quem === f.quem) && (!f.tabela || r.tabela === f.tabela) && (!f.de || dia_(r.em) >= f.de) && (!f.ate || dia_(r.em) <= f.ate)).reverse().slice(0, 60)
  },
  async conferirAuditoria() { historico(); return { ate: registros.length, selo: 'demonstração', total: registros.length, quebra: null, soltos: 0, desligadas: [] } },
  async seloAuditoria() { return null },
  salvarAdiantamento: a => muda(() => por(dados.adiantamentos, a, x => x.id === a.id)),
  excluirAdiantamento: id => muda(() => { dados.adiantamentos = dados.adiantamentos.filter(a => a.id !== id) }),
  async salvarCliente(c) { if (dados.clientes.some(x => x.id !== c.id && x.nome.toLowerCase() === c.nome.toLowerCase())) throw new Error('Já existe um cadastro com esse nome.'); await muda(() => por(dados.clientes, c, x => x.id === c.id)) },
  async fecharMedicao(m, dias) {
    soltos(dias); if (m.numero !== dados.medicoes.filter(x => x.obra_id === m.obra_id).length + 1) throw new Error('Outra medição desta obra acabou de ser feita. Abra a obra de novo.')
    await muda(() => { dados.medicoes.push(m); dados.obraHoras = dados.obraHoras.map(h => dias.includes(h.id) ? { ...h, medicao_id: m.id } : h) })
  },
  async reabrirMedicao(id) {
    const m = dados.medicoes.find(x => x.id === id); if (!m) return
    if (m.recebido > 0) throw new Error('Esta medição já tem recebimento. Desfaça o recebimento antes.')
    if (dados.medicoes.some(x => x.obra_id === m.obra_id && x.numero > m.numero)) throw new Error('Reabra primeiro a medição mais nova desta obra.')
    await muda(() => { dados.medicoes = dados.medicoes.filter(x => x.id !== id); dados.obraHoras = dados.obraHoras.map(h => h.medicao_id === id ? { ...h, medicao_id: null } : h) })
  },
  receberMedicao: (id, recebido, recebido_em) => muda(() => { dados.medicoes = dados.medicoes.map(m => m.id === id ? { ...m, recebido, recebido_em } : m) }),
  salvarProposta: p => muda(() => { const a = dados.propostas.find(x => x.id === p.id); por(dados.propostas, { ...p, viagem_id: a?.viagem_id ?? null, criada_em: a?.criada_em ?? new Date().toISOString() }, x => x.id === p.id) }),
  excluirProposta: id => muda(() => { dados.propostas = dados.propostas.filter(p => p.id !== id) }),
  propostaViagem: (id, viagem_id) => muda(() => { const p = dados.propostas.find(x => x.id === id); if (p) p.viagem_id = viagem_id }),
  salvarRascunho: r => muda(() => por(dados.rascunhos, r, x => x.id === r.id)),
  excluirRascunho: id => muda(() => { dados.rascunhos = dados.rascunhos.filter(r => r.id !== id) }),
  receberFrete: (id, recebido, recebido_em) => muda(() => { Object.assign(dados.fretes.find(f => f.id === id)!, { recebido, recebido_em }) }),
  pagarConta: (id, pago_em) => muda(() => { if (id.startsWith('compra:')) return void Object.assign(dados.compras.find(c => 'compra:' + c.movimento_id === id)!, { pago_em }); if (id.startsWith('obra:')) return void Object.assign(dados.obraGastos.find(g => 'obra:' + g.id === id)!, { pago_em }); Object.assign(dados.lancamentos.find(l => l.id === id)!, { pago_em }) }),
  conferirGasto: id => muda(() => { Object.assign(dados.lancamentos.find(l => l.id === id)!, { conferido: true }) }),
  ligarMaquina: (id, maquina) => muda(() => {
    const { caminhao_id: _c, viagem_id: _v, km: _k, tanque_cheio: _t, conferido: _o, ...g } = dados.lancamentos.find(x => x.id === id)!
    dados.obraGastos.unshift({ ...g, tipo: g.tipo as GastoObra['tipo'], maquina_id: maquina, obra_maquina_id: null, horimetro: null })
    dados.lancamentos = dados.lancamentos.filter(x => x.id !== id)
    dados.notas = dados.notas.map(n => n.lancamento_id === id ? { ...n, lancamento_id: null, obra_gasto_id: id } : n)
  }),
  corrigirLancamento: l => muda(() => { Object.assign(dados.lancamentos.find(x => x.id === l.id)!, l) }),
  fecharAcerto: a => muda(() => { dados.acertos.push(a) }),
  reabrirAcerto: v => muda(() => { dados.acertos = dados.acertos.filter(a => a.viagem_id !== v) }),
  pagarAcerto: (v, pago_em, forma_pagamento) => muda(() => { Object.assign(dados.acertos.find(a => a.viagem_id === v)!, { pago_em, forma_pagamento }) }),
  responderAcerto: (v, concorda, motivo) => muda(() => { Object.assign(dados.acertos.find(a => a.viagem_id === v)!, { concorda, motivo: concorda ? null : motivo || null, respondido_em: new Date().toISOString() }) }),
  salvarSaldo: v => muda(() => { Object.assign(dados.parametros, { saldo_caixa: v, saldo_em: v == null ? null : hoje() }) }),
  async marcarGuia() { guias.add(sessao!.userId) },
  salvarEmpresa: empresa => muda(() => { dados.parametros = { ...dados.parametros, empresa } }),
  salvarParametros: p => muda(() => { dados.parametros = { ...dados.parametros, ...p } }),
  salvarAcesso: a => muda(() => por(dados.acessos, a, x => x.email === a.email)),
  salvarPaineis: (email, paineis) => muda(() => { Object.assign(dados.acessos.find(a => a.email === email)!, { paineis }) }),
  async salvarPrestador(p) { if (dados.prestadores.some(x => x.id !== p.id && x.nome.toLowerCase() === p.nome.toLowerCase())) throw new Error('Já existe um cadastro com esse nome.'); await muda(() => por(dados.prestadores, p, x => x.id === p.id)) },
  async salvarServico(p) { if (dados.servicos.some(x => x.id !== p.id && x.nome.toLowerCase() === p.nome.toLowerCase())) throw new Error('Já existe um cadastro com esse nome.'); await muda(() => por(dados.servicos, p, x => x.id === p.id)) },
  lancar: (l, foto, junto) => muda(() => {
    if (junto?.oficina) anotar(dados, l, junto.oficina)
    if (junto?.posto) { l = { ...l, posto_id: junto.posto.id }; anotarPosto(dados, l, junto.posto) }
    dados.lancamentos.unshift(l); if (foto && l.comprovante) fotos.set(l.comprovante, URL.createObjectURL(foto))
    const c = dados.caminhoes.find(x => x.id === l.caminhao_id)!; if (l.km && l.km > c.km_atual && l.km - c.km_atual < 10000) c.km_atual = l.km
  }),
  iniciarViagem: (id, km) => muda(() => { Object.assign(dados.viagens.find(v => v.id === id)!, { status: 'em_andamento', km_inicial: km, data_saida: hoje() }) }),
  async concluirViagem(id, km) {
    const v = dados.viagens.find(x => x.id === id)!
    if (km <= v.km_inicial!) throw new Error(`O km final deve ser maior que o inicial (${v.km_inicial})`)
    await muda(() => { Object.assign(v, { status: 'concluida', km_final: km, data_chegada: hoje() }); const c = dados.caminhoes.find(x => x.id === v.caminhao_id)!; c.km_atual = Math.max(c.km_atual, km) })
  },
  async sincronizar() { return 0 },
  async reenviar() {},
  async descartar() {},
  excluirLancamento: id => muda(() => { dados.lancamentos = dados.lancamentos.filter(l => l.id !== id); dados.oficina = dados.oficina.filter(l => l.id !== id); dados.notas = dados.notas.filter(n => n.lancamento_id !== id); for (const m of dados.multas) if (m.lancamento_id === id) m.lancamento_id = null }),
  async estadoAvisos() { return push },
  async ligarAvisos() { push = 'ligado' },
  async desligarAvisos() { push = 'desligado' },
  async renovarAvisos() { /* sem servidor na demonstração */ },
  async lerAvisos() { caixa.get(sessao!.userId)?.forEach(a => { a.lido_em ??= hoje() }) },
  async silenciarAvisos(g) { calados.set(sessao!.userId, g) },
  async linkComprovante(p) { return fotos.get(p) ?? null },
  async rotas(o, de, c) {
    await new Promise(r => setTimeout(r, 900))
    const para = Object.keys(ROTAS).find(k => plano(k) === plano(de))
    if (plano(o) !== 'curitiba' || !para) throw new Error(`Na demonstração, as rotas saem de Curitiba para ${Object.keys(ROTAS).map(k => k.split(',')[0]).join(', ')}.`)
    return { de: 'Curitiba, PR', para, semMedidas: !c.altura_m || !c.peso_kg, rotas: ROTAS[para].map(([km, minutos, linha, vias], i) => ({ nome: i ? 'Menos pedágio' : 'Principal', vias, km, minutos, temPedagio: true, kmPedagio: Math.round(km * (i ? .3 : .8)), kmTerra: 0, pedagio: null, linha })) }
  },
  salvarPosto: p => muda(() => por(dados.postos, p, x => x.id === p.id)),
  informarTanque: (id, km, litros) => muda(() => { const c = dados.caminhoes.find(x => x.id === id)!; Object.assign(c, { medidor_km: km, medidor_litros: litros, medidor_em: new Date().toISOString(), km_atual: Math.max(c.km_atual, km) }) }),
  escolherRota: r => muda(() => guardaRota(dados, r)),
  async transito(linha, pos) {
    await new Promise(r => setTimeout(r, 700))
    const ps = decodifica(linha), feito = pos ? onde(ps, pos).feito : 0, total = onde(ps, ps[0]).faltaKm
    const em = (k: number, a: Omit<Alerta, 'km' | 'ponto'>) => k > feito ? [{ ...a, km: Math.round((k - feito) * total), ponto: ps[Math.floor(k * (ps.length - 1))] }] : []
    return { atraso: feito < .4 ? 22 : 6, alertas: [...em(.4, { tipo: 'acidente', titulo: 'Acidente', atraso: 16 }), ...em(.72, { tipo: 'obra', titulo: 'Obra na pista', atraso: 6 })] }
  },
}
