import { daTarde, deEvento, doDia, doPagamento, juntar, type Evento, type NovoAviso } from '../src/dominio/avisos'
import { comDeposito } from '../src/dominio/deposito'
import { sinalDe } from '../src/dominio/acoes'
import type { Dados, Papel } from '../src/dominio/tipos'
import { enviar, gerarChaves, type Aparelho, type Chaves } from './push'

export type Rpc = (nome: string, args?: object) => Promise<any>
interface Lido { chaves: Chaves | null; eventos: Evento[]; acessos: { email: string; papel: Papel; motorista_id: string | null; user_id: string | null }[]; dados: Dados }
interface Pego { id: string; email: string; titulo: string; corpo: string; link: string; acao?: string | null; urgente: boolean; horas: number; naolidos: number; aparelhos: Aparelho[] }

export const hojeEm = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

/** Transforma o que aconteceu (e, às 8h, o que vence; às 18h, os lembretes; na hora marcada pelo administrador, o que pagar) em avisos e entrega nos celulares. Devolve null se a senha não confere. */
export async function rodar(rpc: Rpc, segredo: string | null, quando: 'dia' | 'tarde' | 'pagar' | null, site: string, agora = Date.now(), buscar: typeof fetch = fetch) {
  const x: Lido | null = segredo ? await rpc('avisos_ler', { p_segredo: segredo }) : null
  if (!x) return null
  const chaves: Chaves = x.chaves ?? await gerarChaves().then(k => rpc('avisos_chaves', { p_publica: k.publica, p_privada: k.privada }))

  x.dados = comDeposito(x.dados)
  const novos: (NovoAviso & { email: string; acao?: string })[] = []
  // Quem provocou o evento não precisa ser avisado dele
  const para = (a: NovoAviso, autor: string | null) => { for (const p of x.acessos) if (a.para === 'autor' ? p.user_id === autor : (a.para === 'admins' ? p.papel === 'admin' : a.para === 'atendimento' ? p.papel === 'atendimento' : p.motorista_id === a.para && p.papel === 'motorista') && (!autor || a.mesmoAutor || p.user_id !== autor)) {
    // O toque na notificação já abre o ponto em que a pendência se resolve
    let acao; try { acao = sinalDe(a, x.dados, p.papel, hojeEm(agora)).acao } catch (e) { console.error('botão do aviso', String(e)) } // sem o botão, o aviso chega do mesmo jeito
    novos.push({ ...a, email: p.email, ...(acao && !acao.falar && { link: acao.link, acao: acao.rotulo }) })
  } }
  // Um dado estranho não pode travar a fila: registra e segue
  const tenta = (f: () => void) => { try { f() } catch (e) { console.error('aviso', String(e)) } }
  for (const e of x.eventos) tenta(() => deEvento(e, x.dados, hojeEm(agora)).forEach(a => para(a, e.autor)))
  if (quando === 'tarde') tenta(() => daTarde(x.dados, hojeEm(agora)).forEach(a => para(a, null)))
  if (quando === 'dia') tenta(() => doDia(x.dados, hojeEm(agora)).forEach(a => para(a, null)))
  let pagou = quando === 'pagar'
  if (pagou) try { doPagamento(x.dados, hojeEm(agora)).forEach(a => para(a, null)) } catch (e) { pagou = false; console.error('alerta de pagamentos', String(e)) }
  await rpc('avisos_gravar', { p_avisos: novos, p_eventos: x.eventos.map(e => e.id) })
  if (pagou) await rpc('avisos_pagar_feito', { p_dia: hojeEm(agora) }) // só depois de gravado: se cair antes, o banco chama de novo em 5 minutos

  const pegos: Pego[] = await rpc('avisos_pegar'), falhas: string[] = [], mortos: string[] = []
  let entregues = 0
  await Promise.all([...Map.groupBy(pegos, p => p.email).values()].map(async xs => {
    const j = juntar(xs), o = { horas: Math.max(...xs.map(p => p.horas)), urgente: xs.some(p => p.urgente) }
    const rs = await Promise.all(xs[0].aparelhos.map(async ap => { const r = await enviar(ap, { ...j, tag: xs[0].id, n: xs[0].naolidos }, chaves, site, o, buscar); if (r === 'morto') mortos.push(ap.endpoint); return r }))
    entregues += rs.filter(r => r === 'ok').length
    if (rs.includes('depois') && !rs.includes('ok')) falhas.push(...xs.map(p => p.id)) // chegou em um celular: não repete nos outros
  }))
  if (falhas.length || mortos.length) await rpc('avisos_falhou', { p_ids: falhas, p_mortos: mortos })
  return { eventos: x.eventos.length, avisos: novos.length, entregues, falhas: falhas.length }
}
