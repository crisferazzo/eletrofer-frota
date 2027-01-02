import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { TERMO, enquadra, formataDoc, tamanho, type Ponto } from '../dominio/ficha'
import { nomeMaquina } from '../dominio/maquinas'
import { horas, nomeMotivo, semAssinatura, trabalhadas } from '../dominio/obras'
import type { Assinatura, Dados, HorasMaquina } from '../dominio/tipos'
import { reduzir } from '../foto'
import { entregar, pdf, type Linha } from '../pdf'
import { VerFoto } from './obras'
import { Obr, ErroDe, Falta, Icone, Janela, junta, dt, dtAno, nu, useApp } from '../ui'

export const Traco = ({ t }: { t: string }) => <svg className="traco" viewBox="0 0 600 220" role="img" aria-label="Assinatura"><path d={t} /></svg>
/** Celular em pé: o conteúdo deita, com a linha no comprimento do aparelho. Já deitado, fica como está. */
const giroDe = () => innerHeight > innerWidth ? 90 : 0
/**
 * Tela inteira para assinar, só com a linha de apoio. A linha não faz parte da assinatura.
 * A linha corre sempre no lado comprido do celular. Pede a trava na vertical; onde ela não existe (iPhone), a tela se ajusta ao virar.
 * O traço vai direto ao desenho, sem passar pelo React, para acompanhar o dedo.
 */
function TelaAssinatura({ pronto, fechar }: { pronto(t: string): void; fechar(): void }) {
  const r = useRef<HTMLDialogElement>(null), p = useRef<SVGPathElement>(null), riscos = useRef<Ponto[][]>([]), dedo = useRef<number | null>(null), [tem, setTem] = useState(false)
  const [giro, setGiro] = useState(giroDe), solto = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    r.current!.showModal(); r.current!.focus({ preventScroll: true })
    const o = screen.orientation as (ScreenOrientation & { lock?(t: string): Promise<void> }) | undefined, ve = () => setGiro(giroDe())
    void o?.lock?.('portrait').then(ve, () => { /* só alguns aparelhos deixam */ })
    addEventListener('resize', ve); addEventListener('orientationchange', ve)
    return () => { removeEventListener('resize', ve); removeEventListener('orientationchange', ve); clearTimeout(solto.current); try { o?.unlock?.() } catch { /* nada a soltar */ } }
  }, [])
  const pinta = () => p.current!.setAttribute('d', riscos.current.map(l => 'M' + (l.length > 1 ? l : [l[0], [l[0][0] + .5, l[0][1]]]).map(a => a.join(' ')).join('L')).join(''))
  const anda = (e: PointerEvent<SVGSVGElement>) => {
    if (dedo.current !== e.pointerId) return
    const b = e.currentTarget.getBoundingClientRect(), l = riscos.current.at(-1)!, n = e.nativeEvent, xs = n.getCoalescedEvents?.() ?? []
    for (const x of xs.length ? xs : [n]) { const vx = x.clientX - b.left, vy = x.clientY - b.top, a: Ponto = giro ? [vy, b.width - vx] : [vx, vy], u = l.at(-1); if (!u || Math.hypot(a[0] - u[0], a[1] - u[1]) >= 1.5) l.push(a) }
    pinta()
  }
  const solta = (e: PointerEvent) => { if (dedo.current !== e.pointerId) return; dedo.current = null; setTem(tamanho(riscos.current) > 60); solto.current = setTimeout(() => r.current?.classList.remove('riscando'), 350) }
  return createPortal(<dialog ref={r} tabIndex={-1} className="assina" data-giro={giro || undefined} aria-label="Assinatura do cliente" onCancel={e => { e.preventDefault(); e.stopPropagation(); fechar() }}>
    <svg role="img" aria-label="Assine aqui, com o dedo" onPointerDown={e => { if (dedo.current != null) return; dedo.current = e.pointerId; clearTimeout(solto.current); r.current!.classList.add('riscando'); e.currentTarget.setPointerCapture(e.pointerId); riscos.current.push([]); anda(e) }} onPointerMove={anda} onPointerUp={solta} onPointerCancel={solta}><path ref={p} /></svg><i />
    <button type="button" className="sair" aria-label="Voltar sem assinar" onClick={fechar}><Icone n="x" /></button>
    <footer><button type="button" onClick={() => { riscos.current = []; dedo.current = null; pinta(); setTem(false) }}><span><Icone n="repetir" /></span>Refazer</button><button type="button" className="ok" disabled={!tem} onClick={() => pronto(enquadra(riscos.current))}><span><Icone n="ok" /></span>Confirmar</button></footer></dialog>, document.body)
}

/** O cliente confere as horas e assina o termo. Funciona sem sinal. */
export function Assinar({ h, fechar }: { h: HorasMaquina; fechar(): void }) {
  const { d, api, fazer } = useApp(), [t, setT] = useState(''), [tela, setTela] = useState(false), [foto, setFoto] = useState<File | null>(null), u = useMemo(() => foto ? URL.createObjectURL(foto) : '', [foto]), [velhaFoto, setVelhaFoto] = useState(false), i = d.obraItens.find(x => x.id === h.obra_maquina_id), m = d.maquinas.find(x => x.id === i?.maquina_id), c = d.clientes.find(x => x.id === d.obras.find(o => o.id === i?.obra_id)?.cliente_id)
  // Uma assinatura cobre todos os dias deste operador na obra que ainda estão sem ela
  const [dias] = useState(() => semAssinatura(d, i?.obra_id ?? '').filter(x => x.motorista_id === h.motorista_id).sort((a, b) => a.data.localeCompare(b.data) || a.inicial - b.inicial)), soma = dias.reduce((s, x) => s + trabalhadas(x), 0)
  useEffect(() => () => { if (u) URL.revokeObjectURL(u) }, [u])
  return <Janela titulo="Assinatura do cliente" acao="Confirmar assinatura" fechar={fechar} alterado={t + (foto ? `${foto.name}${foto.lastModified}` : '')} enviar={async () => {
    if (!c) throw new Error('Esta obra está sem cliente. Peça ao escritório para completar o cadastro.')
    junta({ traco: () => { if (!t) throw new Falta('f-traco', 'Falta a assinatura.') }, selfie: () => { if (!foto) throw new Falta('f-selfie', 'Falta a selfie de quem assinou.') } })
    if (!foto) return // a falta acima já parou; isto só avisa o TypeScript
    const b = await reduzir(foto), selfie = `${h.motorista_id}/selfie-${crypto.randomUUID()}.jpg`, assinado_em = new Date().toISOString()
    await fazer(() => api.assinarDias(dias.map(x => ({ dia_id: x.id, nome: c.nome, documento: c.documento ?? null, traco: t, inicial: x.inicial, final: x.final!, selfie, termo: 1, assinado_em })), b), dias.length > 1 ? 'Fichas assinadas' : 'Ficha assinada')
  }}>
    {c ? <div><h3>{c.nome}</h3>{c.documento && <p className="suave p">{c.documento.length === 11 ? 'CPF' : 'CNPJ'} {formataDoc(c.documento)}</p>}</div> : <p className="nota">Esta obra está sem cliente. Peça ao escritório para completar o cadastro.</p>}
    <div><p className="suave p">{nomeMaquina(m?.tipo)}{m?.modelo && `, ${m.modelo}`}</p><b className="num" style={{ fontSize: 28 }}>{horas(soma)}</b>{dias.length > 1 && <span className="suave">, em {dias.length} dias</span>}
      <table><tbody>{dias.map(x => <tr key={x.id}><td>{dtAno(x.data)}<br /><span className="suave p">Horímetro {nu(x.inicial, 1)} a {nu(x.final!, 1)}{x.parada_horas > 0 && `. Parada ${horas(x.parada_horas)}, ${nomeMotivo(x.parada_motivo).toLowerCase()}`}</span></td><td className="dir num">{horas(trabalhadas(x))}</td></tr>)}</tbody></table></div>
    <div><h3>Termo de responsabilidade</h3><p className="suave">{TERMO[1]}</p></div>
    <button type="button" id="f-traco" className={'quadro-assina' + (t ? ' feita' : '')} onClick={() => setTela(true)}>{t ? <><Traco t={t} /><span>Assinar de novo</span></> : <span>Toque para assinar<Obr /></span>}</button><ErroDe campo="f-traco" />
    {tela && <TelaAssinatura fechar={() => setTela(false)} pronto={x => { setT(x); setTela(false) }} />}
    {/* capture abre direto a câmera da frente; no computador, onde só dá para escolher arquivo, vale a hora da foto */}
    <div className="pilha" style={{ gap: 8 }}><label className="foto selfie">{u ? <img src={u} alt="Selfie de quem assinou" /> : <Icone n="camera" />}<span>{foto ? 'Selfie tirada. Tirar outra' : <>Tirar selfie de quem assinou<Obr /></>}</span><input id="f-selfie" type="file" accept="image/*" capture="user" onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; const velha = Date.now() - x.lastModified > 10 * 60000; setVelhaFoto(velha); setFoto(velha ? null : x) }} /></label>
      <ErroDe campo="f-selfie" />{velhaFoto && <p className="erro" role="alert">Essa foto é antiga. Tire a selfie agora, com a câmera.</p>}<p className="suave p">A foto comprova que o cliente estava presente ao assinar. Só o escritório e o operador deste dia podem ver.</p></div>
  </Janela>
}

const mudou = (h: HorasMaquina, a: Assinatura) => Number(a.inicial) !== Number(h.inicial) || Number(a.final) !== Number(h.final)
export function pdfFicha(d: Dados, h: HorasMaquina, a?: Assinatura) {
  const i = d.obraItens.find(x => x.id === h.obra_maquina_id), o = d.obras.find(x => x.id === i?.obra_id), m = d.maquinas.find(x => x.id === i?.maquina_id), c = d.clientes.find(x => x.id === o?.cliente_id), op = d.motoristas.find(x => x.id === h.motorista_id)
  const x = (e: string, v?: string | null | false): Linha[] => v ? [{ t: 'texto', e, d: v }] : []
  const l: Linha[] = [{ t: 'titulo', e: 'Controle de horas de máquina' }, ...cabecalho(d), { t: 'espaco', n: 10 }, ...x('Data', dtAno(h.data)), ...x('Cliente', c?.nome), ...x('CPF ou CNPJ', c?.documento && formataDoc(c.documento)), ...x('Telefone', c?.telefone), ...x('Endereço', c?.endereco), ...x('Obra', o?.nome), ...x('Local', o?.local),
    { t: 'espaco', n: 4 }, { t: 'risco' }, { t: 'espaco', n: 6 }, ...x('Equipamento', [nomeMaquina(m?.tipo), m?.modelo, m?.identificacao].filter(Boolean).join(', ')), ...x('Operador', op?.nome), ...x('Horímetro inicial', nu(h.inicial, 1)), ...x('Horímetro final', nu(h.final ?? h.inicial, 1)), ...x('Horas paradas', h.parada_horas > 0 && `${horas(h.parada_horas)}, ${nomeMotivo(h.parada_motivo).toLowerCase()}`), { t: 'total', e: 'Total de horas', d: horas(trabalhadas(h)) },
    ...(h.obs ? [{ t: 'espaco', n: 4 }, { t: 'sub', e: 'Obs.: ' + h.obs }] as Linha[] : []), { t: 'espaco', n: 8 }, { t: 'risco' }, { t: 'espaco', n: 6 }, { t: 'texto', e: 'Termo de responsabilidade da operação' }, { t: 'sub', e: TERMO[a?.termo ?? 1] }, { t: 'espaco', n: 10 },
    ...(a ? [{ t: 'traco', d: a.traco }, { t: 'assina', e: [a.nome, a.documento && formataDoc(a.documento)].filter(Boolean).join(', ') }, { t: 'sub', e: `Assinado na tela do celular do operador em ${new Date(a.assinado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.${a.selfie ? ' A selfie de quem assinou está guardada no aplicativo.' : ''}` }] as Linha[] : [{ t: 'espaco', n: 24 }, { t: 'assina', e: 'Assinatura do cliente' }] as Linha[]),
    ...(a && mudou(h, a) ? [{ t: 'sub', e: `As horas foram corrigidas depois da assinatura. A pessoa assinou ${horas(a.final - a.inicial)}.` } as Linha] : [])]
  return pdf('ELETROFER', l)
}
/** Dados da empresa, preenchidos em Ajustes. */
export const cabecalho = (d: Dados): Linha[] => { const e = d.parametros.empresa; return e ? [[e.nome, e.documento && formataDoc(e.documento)], [e.telefone, e.endereco]].map(x => x.filter(Boolean).join(', ')).filter(Boolean).map(x => ({ t: 'sub', e: x })) : [] }

/** Embaixo de um dia: a assinatura, ou o pedido dela, e a ficha em PDF. */
export function Ficha({ h, colher }: { h: HorasMaquina; colher?: () => void }) {
  const { d } = useApp(), a = d.obraAssinaturas.find(x => x.dia_id === h.id), velha = a && mudou(h, a)
  if (h.final == null) return null
  return <div className="linha ficha-dia">{a && <Traco t={a.traco} />}{a && <VerFoto c={a.selfie} t="Selfie" />}<p className="suave p">{a ? `Assinada por ${a.nome}${(s => s === h.data ? '' : ` em ${dt(s)}`)(new Date(a.assinado_em).toLocaleDateString('sv-SE'))}` : 'Sem assinatura do cliente'}{velha && <><br /><span style={{ color: 'var(--aviso)' }}>As horas mudaram depois. Colha de novo.</span></>}</p>
    <div className="linha" style={{ gap: 8 }}>{colher && (!a || velha) && <button type="button" className="bt" onClick={colher}>Colher assinatura</button>}<button type="button" className="bt txt" aria-label={`Ficha em PDF de ${dt(h.data)}`} onClick={() => void entregar(pdfFicha(d, h, a), `ficha-${h.data}.pdf`)}><Icone n="baixar" />PDF</button></div></div>
}
