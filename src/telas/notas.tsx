import { useState } from 'react'
import type { Api } from '../dados/api'
import { MIME, NOTA_MAX, alvoDaNota, difere, lerXml, notasDe, tipoArquivo, type LidaDoXml } from '../dominio/nota'
import { FORMAS_GASTO, type FormaGasto, type NotaFiscal } from '../dominio/tipos'
import { reduzir } from '../foto'
import { Campo, Falta, Icone, dt, rs2, useApp } from '../ui'

/* Forma de pagamento ------------------------------------------------------------------------------------------------------ */
const DADOS: Partial<Record<FormaGasto, [string, string]>> = { boleto: ['Linha digitável do boleto (opcional)', 'Para copiar na hora de pagar.'], cheque: ['Número do cheque (opcional)', 'Ajuda a conferir a compensação.'], pix: ['Chave PIX (opcional)', 'Para copiar na hora de pagar.'], transferencia: ['Banco, agência e conta (opcional)', 'Para copiar na hora de pagar.'] }
type Liga = { id: string; value: string; onChange: (e: { target: { value: string } }) => void }
/** Obrigatória em todo gasto. dados: o campo a mais que ajuda a pagar; sem ele, só a forma. */
export const CampoForma = ({ forma, dados, obr = true }: { forma: Liga; dados?: Liga; obr?: boolean }) => { const x = DADOS[forma.value as FormaGasto]; return <>
  <Campo obr={obr} r="Forma de pagamento"><select {...forma}><option value="">Escolha</option>{FORMAS_GASTO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo>
  {dados && x && <Campo r={x[0]} dica={x[1]}><input {...dados} maxLength={200} autoComplete="off" /></Campo>}</> }
export const exigeForma = (v: string): FormaGasto => { if (!v) throw new Falta('f-forma', 'Escolha a forma de pagamento.'); return v as FormaGasto }

/* Notas fiscais ----------------------------------------------------------------------------------------------------------- */
export interface Pronta { id: string; nome: string; tipo: NotaFiscal['tipo']; arquivo: Blob; lida: LidaDoXml | null }
/** Confere o arquivo e lê o XML. A foto é reduzida; PDF e XML seguem como vieram, porque valem como documento. */
export async function prepara(f: File): Promise<Pronta> {
  const tipo = tipoArquivo(f.name, f.type)
  if (!tipo) throw new Error(`${f.name}: envie foto, PDF ou XML.`)
  const arquivo = tipo === 'imagem' ? await reduzir(f).catch(() => { throw new Error(`Não foi possível abrir a foto ${f.name}.`) }) : f
  if (arquivo.size > NOTA_MAX) throw new Error(`${f.name} passa de 10 MB.`)
  if (!arquivo.size) throw new Error(`${f.name} está vazio.`)
  const lida = tipo === 'xml' ? lerXml(await f.text()) : null
  if (tipo === 'xml' && !lida) throw new Error(`${f.name} não parece uma nota fiscal.`)
  return { id: crypto.randomUUID(), nome: f.name.slice(-200) || 'nota', tipo, arquivo, lida }
}
export const enviaNota = (api: Api, gasto: string, p: Pronta) => api.anexarNota({ id: p.id, ...alvoDaNota(gasto), arquivo: `${gasto.replace(':', '-')}/${p.id}.${MIME[p.tipo][0]}`, nome: p.nome, tipo: p.tipo, numero: p.lida?.numero ?? null, chave: p.lida?.chave ?? null, valor: p.lida?.valor ?? null }, p.arquivo)
const TIPO = { imagem: 'Foto', pdf: 'PDF', xml: 'XML' }
const resumo = (n: { tipo: NotaFiscal['tipo']; numero: string | null; valor: number | null }) => [TIPO[n.tipo], n.numero && `nota ${n.numero}`, n.valor != null && rs2(n.valor)].filter(Boolean).join(', ')
/** No celular, o primeiro botão abre a câmera direto; o outro fica para galeria e arquivos. */
const Botao = ({ indo, muda, id, doc }: { doc?: boolean; indo: boolean; muda(fs: File[]): void; id: string }) => {
  const escolheu = (e: { target: HTMLInputElement }) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) muda(fs) }
  return <><label className="foto so-toque"><Icone n="camera" /><span>Tirar foto</span><input id={id + '-camera'} type="file" disabled={indo} accept="image/*" capture="environment" onChange={escolheu} /></label>
    <label className="foto">{indo ? <span className="gira" /> : <Icone n="conta" />}<span>{indo ? 'Enviando' : doc ? 'Anexar foto ou PDF' : 'Anexar nota fiscal: foto, PDF ou XML'}</span><input id={id} type="file" multiple disabled={indo} accept={'image/*,application/pdf,.pdf' + (doc ? '' : ',.xml,text/xml,application/xml')} onChange={escolheu} /></label></> }

/** Em um gasto que ainda não foi salvo: os arquivos esperam e sobem junto com ele. */
export function EscolheNotas({ v, muda, leu, doc }: { /** Título, quando não é nota fiscal. */ doc?: string; v: Pronta[]; muda(x: Pronta[]): void; leu?(l: LidaDoXml): void }) {
  const [erro, setErro] = useState('')
  const inclui = async (fs: File[]) => { setErro(''); const novas: Pronta[] = []; for (const f of fs) try { novas.push(await prepara(f)) } catch (e) { setErro((e as Error).message) } muda([...v, ...novas]); const x = novas.find(n => n.lida)?.lida; if (x) leu?.(x) }
  return <div className="pilha" style={{ gap: 8 }}><span className="rot">{doc ?? 'Nota fiscal'} (opcional)</span>{v.map(n => <div className="fila via" key={n.id}><div><h3 className="arq">{n.nome}</h3><p className="suave p">{resumo({ tipo: n.tipo, numero: n.lida?.numero ?? null, valor: n.lida?.valor ?? null })}</p></div><button type="button" className="bt txt" onClick={() => muda(v.filter(x => x !== n))}>Tirar</button></div>)}<Botao doc={!!doc} id="nota-nova" indo={false} muda={fs => void inclui(fs)} />{erro && <p className="erro" role="alert">{erro}</p>}</div>
}
/** Notas de um gasto já lançado. Anexa e apaga na hora, sem depender do botão de salvar. */
export function Notas({ gasto, valor, parcela, doc }: { doc?: string; gasto: string; valor: number; parcela?: boolean }) {
  const { d, s, api, fazer } = useApp(), ns = notasDe(d.notas, gasto), [indo, setIndo] = useState(false), [erro, setErro] = useState(''), [certeza, setCerteza] = useState('')
  if (s.papel !== 'admin') return null
  const inclui = async (fs: File[]) => { setErro(''); setIndo(true); try { const ps: Pronta[] = []; for (const f of fs) ps.push(await prepara(f)); await fazer(async () => { for (const p of ps) await enviaNota(api, gasto, p) }, doc ? 'Arquivo anexado' : ps.length > 1 ? 'Notas anexadas' : 'Nota anexada') } catch (e) { setErro((e as Error).message) } finally { setIndo(false) } }
  // A janela abre antes da resposta: depois dela, o navegador do celular bloquearia
  const abre = async (n: NotaFiscal) => { setErro(''); const w = n.tipo === 'xml' ? null : open('', '_blank'), u = await api.linkNota(n).catch(() => null); if (!u) { w?.close(); return setErro('Não foi possível abrir o arquivo. Verifique a internet.') } if (w) { w.opener = null; w.location.href = u } else { const a = document.createElement('a'); a.href = u; a.download = n.nome; document.body.append(a); a.click(); a.remove() } }
  return <section className="pilha" style={{ gap: 8 }} onChange={e => e.stopPropagation()}><h3>{doc ?? 'Nota fiscal'}</h3>{ns.map(n => <div className="fila via" key={n.id}><div><button type="button" className="bt txt na-linha arq" onClick={() => void abre(n)}>{n.nome}</button><p className="suave p">{[resumo(n), n.criado_em && `anexada em ${dt(n.criado_em.slice(0, 10))}`].filter(Boolean).join(', ')}</p>{!doc && difere(n, valor, parcela) && <p className="p" style={{ color: 'var(--aviso)' }}>O valor da nota não é o mesmo do gasto.</p>}</div>
    <button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => { if (certeza !== n.id) return setCerteza(n.id); setErro(''); fazer(() => api.excluirNota(n), doc ? 'Arquivo apagado' : 'Nota apagada').catch(e => setErro(e.message)) }}>{certeza === n.id ? 'Confirmar' : 'Apagar'}</button></div>)}
    <Botao doc={!!doc} id="nota-anexa" indo={indo} muda={fs => void inclui(fs)} />{erro && <p className="erro" role="alert">{erro}</p>}</section>
}
