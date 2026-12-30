import type { Api } from '../dados/api'
import type { Conferencia, Dados, Registro } from './tipos'

/* O registro mora no banco, que só deixa acrescentar. Aqui, a leitura em português e a conferência dos selos. */
export const TABELAS: Record<string, string> = { propostas: 'Proposta', viagens: 'Viagem', viagem_fretes: 'Frete', viagem_rotas: 'Rota', lancamentos: 'Gasto', notas_fiscais: 'Nota fiscal', multas: 'Multa', feriados: 'Feriado', adiantamentos: 'Adiantamento', acertos: 'Acerto', motoristas: 'Motorista', motorista_custos: 'Custos do motorista', caminhoes: 'Caminhão', caminhao_custos: 'Custos do caminhão', financiamentos: 'Financiamento', atribuicoes: 'Quem dirige', documentos: 'Vencimento', clientes: 'Cliente', acessos: 'Acesso ao app', parametros: 'Ajustes', prestadores: 'Oficina', servicos: 'Serviço de oficina', postos: 'Posto', maquinas: 'Máquina', maquina_valores: 'Valor da máquina', maquina_custos: 'Reserva da máquina', obras: 'Obra', obra_maquinas: 'Máquina na obra', obra_valores: 'Valores da obra', obra_horas: 'Dia de máquina', obra_gastos: 'Gasto de obra', obra_assinaturas: 'Assinatura do cliente', medicoes: 'Medição', rascunhos: 'Rascunho', depositos: 'Depósito', deposito_movimentos: 'Diesel do depósito', deposito_compras: 'Compra de diesel' }
const CAMPOS: Record<string, string> = { auto: 'Número do auto', orgao: 'Órgão', local: 'Local', expedida_em: 'Notificação expedida em', indicar_ate: 'Indicar motorista até', defesa_ate: 'Defesa até', indicacao: 'Indicação do motorista', defesa: 'Defesa', cancelada_em: 'Cancelada em', obs: 'Observação', multa_id: 'Multa', forma: 'Forma de pagamento', dados_pagamento: 'Dados do pagamento', alerta_pagar: 'Alerta do que pagar', chave: 'Chave da nota', arquivo: 'Arquivo', anual: 'Todo ano', lancamento_id: 'Gasto', obra_gasto_id: 'Gasto de máquina', movimento_id: 'Movimento do depósito', servico_id: 'Serviço', prestador_id: 'Oficina', posto_id: 'Posto', vale_pedagio: 'Vale-pedágio', valor: 'Valor', litros: 'Litros', km: 'Km', data: 'Data', tipo: 'Tipo', descricao: 'Descrição', status: 'Situação', motorista_id: 'Motorista', caminhao_id: 'Caminhão', viagem_id: 'Viagem', cliente_id: 'Cliente', maquina_id: 'Máquina', deposito_id: 'Depósito', data_saida: 'Saída', data_chegada: 'Chegada', km_inicial: 'Km inicial', km_final: 'Km final', km_atual: 'Km atual', km_previsto: 'Km previsto', km_vazio: 'Km vazio', comissao_pct: 'Comissão (%)', salario_mensal: 'Salário', recebido: 'Recebido', recebido_em: 'Recebido em', pago_em: 'Pago em', pago_por: 'Quem pagou', vencimento: 'Vencimento', bomba: 'Número da bomba', em: 'Data e hora', saldo: 'Saldo', ativo: 'Ativo', papel: 'Perfil', nome: 'Nome', email: 'E-mail', telefone: 'Telefone', documento: 'CPF ou CNPJ', origem: 'Origem', destino: 'Destino', carga: 'Carga', horimetro: 'Horímetro', inicial: 'Horímetro inicial', final: 'Horímetro final', oleos: 'Óleos', conferido: 'Conferido', comprovante: 'Foto', tanque_cheio: 'Completou o tanque', visivel_motorista: 'Motorista vê o valor', preco_diesel: 'Preço do diesel', margem_alvo_pct: 'Margem desejada', saldo_caixa: 'Saldo do caixa', minimo_litros: 'Estoque mínimo', saldo_inicial: 'Litros medidos', capacidade: 'Capacidade', linhas: 'Linhas que já existiam', placa: 'Placa', modelo: 'Modelo', prazo_dias: 'Prazo', concorda: 'Concorda' }
export const nomeCampo = (k: string) => CAMPOS[k] ?? (s => s[0].toUpperCase() + s.slice(1))(k.replace(/_id$/, '').replaceAll('_', ' '))
const ESCONDE = new Set(['id', 'criado_em', 'criado_por', 'user_id', 'km_base', 'km_base_em', 'numero', 'ordem'])

/** O valor como gente lê: nomes no lugar dos códigos, datas e números daqui. */
const REAIS = /^(valor|recebido|vale_pedagio|frete|comissao|diarias|diaria|gastos|adiantado|saldo|salario_mensal|preco_diesel|saldo_caixa|ipva_anual|seguro_anual|outros_anual|reserva_hora)$|^valor_/
const TIPOS: Record<string, string> = { combustivel: 'combustível', pedagio: 'pedágio', mecanica: 'mecânica', alimentacao: 'alimentação', saida: 'saída', ipva: 'IPVA e licenciamento', cartao: 'cartão', transferencia: 'transferência', pix: 'PIX', tag: 'tag de pedágio' }
export function valorCampo(k: string, v: unknown, d: Dados): string {
  if (v == null || v === '') return 'vazio'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'number') return REAIS.test(k) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : v.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
  if (typeof v === 'object') return 'resumo' in v ? `conteúdo longo (${String((v as { resumo: string }).resumo).slice(0, 8)})` : Array.isArray(v) ? v.join(', ') || 'vazio' : JSON.stringify(v).slice(0, 160)
  const s = String(v), de = (xs: { id: string }[], f: (x: any) => string) => { const x = xs.find(y => y.id === s); return x ? f(x) : s.slice(0, 8) }
  if (k === 'motorista_id') return de(d.motoristas, m => m.nome)
  if (k === 'caminhao_id') return de(d.caminhoes, c => c.placa)
  if (k === 'cliente_id') return de(d.clientes, c => c.nome)
  if (k === 'maquina_id') return de(d.maquinas, m => m.modelo)
  if (k === 'deposito_id') return de(d.depositos, x => x.nome)
  if (k === 'servico_id') return de(d.servicos, x => x.nome)
  if (k === 'prestador_id') return de(d.prestadores, x => x.nome)
  if (k === 'posto_id') return de(d.postos, x => x.nome)
  if (k === 'tipo' && TIPOS[s]) return TIPOS[s]
  if (k === 'viagem_id') return de(d.viagens, x => `${x.numero}, ${x.destino}`)
  if (/^\d{4}-\d\d-\d\dT/.test(s)) return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return s.split('-').reverse().join('/')
  return s.replaceAll('_', ' ')
}
/** De que coisa se trata, quando ela ainda existe nos dados carregados. */
export function doQue(r: Registro, d: Dados): string {
  const t = { ...r.antes, ...r.depois } as Record<string, any>, id = r.chave?.split(',')[0] ?? ''
  const cam = (x?: string) => d.caminhoes.find(c => c.id === x)?.placa, mot = (x?: string) => d.motoristas.find(m => m.id === x)?.nome, via = (x?: string) => { const v = d.viagens.find(y => y.id === x); return v && `${v.numero}, ${v.destino}` }
  switch (r.tabela) {
    case 'caminhoes': case 'caminhao_custos': case 'financiamentos': case 'documentos': return cam(id) ?? t.placa ?? ''
    case 'motoristas': case 'motorista_custos': return mot(id) ?? t.nome ?? ''
    case 'viagens': case 'viagem_rotas': case 'acertos': return via(id) ?? t.destino ?? ''
    case 'viagem_fretes': return via(d.fretes.find(f => f.id === id)?.viagem_id ?? t.viagem_id) ?? ''
    case 'lancamentos': { const l = d.lancamentos.find(x => x.id === id); return cam(l?.caminhao_id ?? t.caminhao_id) ?? '' }
    case 'multas': return cam(d.multas.find(x => x.id === id)?.caminhao_id ?? t.caminhao_id) ?? ''
    case 'deposito_movimentos': { const m = d.movimentos.find(x => x.id === id); return d.depositos.find(x => x.id === (m?.deposito_id ?? t.deposito_id))?.nome ?? '' }
    case 'clientes': return d.clientes.find(c => c.id === id)?.nome ?? t.nome ?? ''
    case 'obras': return d.obras.find(o => o.id === id)?.nome ?? t.nome ?? ''
    case 'maquinas': case 'maquina_valores': case 'maquina_custos': return d.maquinas.find(m => m.id === id)?.modelo ?? t.modelo ?? ''
    case 'acessos': return r.operacao === 'entrou' ? '' : id
    default: return t.nome ?? ''
  }
}
export const mudancas = (r: Registro) => [...new Set([...Object.keys(r.antes ?? {}), ...Object.keys(r.depois ?? {})])].filter(k => !ESCONDE.has(k)).map(k => ({ k, antes: r.antes?.[k], depois: r.depois?.[k] })).filter(x => r.operacao === 'alterou' || (x.depois ?? x.antes) != null)

/* Conferência ------------------------------------------------------------------------------------------------------------- */
const CH = 'frota:selo-auditoria'
export interface Selo { n: number; selo: string }
export const seloGuardado = (): Selo | null => { try { return JSON.parse(localStorage.getItem(CH) ?? 'null') } catch { return null } }
const guarda = (s: Selo) => { try { localStorage.setItem(CH, JSON.stringify(s)) } catch { /* sem espaço */ } }
export interface Laudo { ok: boolean; total: number; problemas: string[]; desde: number | null }
/**
 * Refaz a corrente toda e compara com o último selo que este aparelho viu. Quem reescrevesse o registro inteiro, com a senha do banco,
 * conseguiria uma corrente perfeita, mas com selos diferentes dos que já estão guardados nos aparelhos dos administradores.
 */
export async function conferir(api: Pick<Api, 'demo' | 'conferirAuditoria' | 'seloAuditoria'>, avanca?: (parte: number) => void, visto = api.demo ? null : seloGuardado()): Promise<Laudo> {
  const problemas: string[] = []; let c: Conferencia, de = 0
  do { c = await api.conferirAuditoria(de); if (c.ate <= de) break; de = c.ate; avanca?.(c.total ? de / c.total : 1) } while (c.quebra == null && de < c.total)
  if (c.quebra != null) problemas.push(`O registro nº ${c.quebra} foi alterado ou apagado por fora do app.`)
  if (c.soltos > 0) problemas.push(`${c.soltos} ${c.soltos === 1 ? 'registro está' : 'registros estão'} sem selo.`)
  if (c.desligadas.length) problemas.push(`O registro foi desligado em: ${c.desligadas.map(t => TABELAS[t] ?? t).join(', ')}.`)
  if (visto) {
    const s = await api.seloAuditoria(visto.n)
    if (!s || s.selo !== visto.selo) problemas.push(`O selo nº ${visto.n}, guardado neste aparelho, não é mais o mesmo: o registro foi reescrito ou encurtado.`)
  }
  // Com problema, o selo antigo fica: ele é a prova
  if (!problemas.length && de > 0 && !api.demo) guarda({ n: de, selo: c.selo })
  return { ok: !problemas.length, total: c.total, problemas, desde: visto?.n ?? null }
}
/** A cada abertura do app, em silêncio: só compara o selo guardado e guarda o novo. Falso quando não confere. */
export async function vigia(api: Pick<Api, 'seloAuditoria'>): Promise<boolean> {
  const visto = seloGuardado(), s = visto && await api.seloAuditoria(visto.n)
  if (visto && (!s || s.selo !== visto.selo)) return false
  const novo = await api.seloAuditoria(); if (novo) guarda(novo)
  return true
}
