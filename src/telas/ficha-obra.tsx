import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { TERMO, docValido, formataDoc, limpaDoc } from '../dominio/ficha'
import { nomeMaquina } from '../dominio/maquinas'
import { horas, nomeMotivo, trabalhadas } from '../dominio/obras'
import type { Assinatura, Dados, HorasMaquina } from '../dominio/tipos'
import { reduzir } from '../foto'
import { entregar, pdf, type Linha } from '../pdf'
import { VerFoto } from './obras'
import { Campo, Icone, Janela, dt, dtAno, nu, useApp, useForm } from '../ui'

export const Traco = ({ t }: { t: string }) => <svg className="traco" viewBox="0 0 600 220" role="img" aria-label="Assinatura"><path d={t} /></svg>
/** Quadro para assinar com o dedo. Guarda só o desenho, em pontos inteiros. */
function Quadro({ t, muda }: { t: string; muda(t: string): void }) {
  const r = useRef<SVGSVGElement>(null), ult = useRef<[number, number] | null>(null), atual = useRef(t); atual.current = t
  const ponto = (e: PointerEvent): [number, number] => { const b = r.current!.getBoundingClientRect(), l = (v: number, m: number) => Math.round(Math.min(m, Math.max(0, v * m))); return [l((e.clientX - b.left) / b.width, 600), l((e.clientY - b.top) / b.height, 220)] }
  const poe = (x: string) => { atual.current += x; muda(atual.current) }
  return <div className="quadro-assina"><svg ref={r} viewBox="0 0 600 220" aria-label="Assine aqui com o dedo" role="img" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const p = ult.current = ponto(e); poe(`M${p[0]} ${p[1]}L${p[0] + 1} ${p[1]}`) }}
    onPointerMove={e => { if (!ult.current || atual.current.length > 15900) return; const p = ponto(e); if (Math.hypot(p[0] - ult.current[0], p[1] - ult.current[1]) < 4) return; ult.current = p; poe(`L${p[0]} ${p[1]}`) }} onPointerUp={() => { ult.current = null }} onPointerCancel={() => { ult.current = null }}><path d="M40 176H560" className="guia-l" /><path d={t} /></svg>
    {t ? <button type="button" className="bt txt" onClick={() => muda('')}>Limpar</button> : <span className="suave p">Assine aqui com o dedo</span>}</div>
}

/** O cliente confere as horas e assina o termo. Funciona sem sinal. */
export function Assinar({ h, fechar }: { h: HorasMaquina; fechar(): void }) {
  const { d, api, fazer } = useApp(), [t, setT] = useState(''), [foto, setFoto] = useState<File | null>(null), u = useMemo(() => foto ? URL.createObjectURL(foto) : '', [foto]), [velhaFoto, setVelhaFoto] = useState(false), f = useForm({ nome: '', doc: '' }), i = d.obraItens.find(x => x.id === h.obra_maquina_id), m = d.maquinas.find(x => x.id === i?.maquina_id)
  useEffect(() => () => { if (u) URL.revokeObjectURL(u) }, [u])
  return <Janela titulo="Assinatura do cliente" acao="Confirmar assinatura" fechar={fechar} enviar={async () => {
    const nome = f.txt('nome', 'Nome de quem assina').slice(0, 120), documento = limpaDoc(f.v.doc) || null
    if (nome.length < 3) throw new Error('Escreva o nome de quem assina.')
    if (documento && !docValido(documento)) throw new Error('Confira o CPF ou CNPJ.')
    if (t.length < 40) throw new Error('Falta assinar no quadro.')
    if (!foto) throw new Error('Falta a selfie de quem assinou.')
    const selfie = await reduzir(foto)
    await fazer(() => api.assinarDia({ selfie: `${h.motorista_id}/selfie-${crypto.randomUUID()}.jpg`, dia_id: h.id, nome, documento, traco: t, inicial: h.inicial, final: h.final!, termo: 1, assinado_em: new Date().toISOString() }, selfie), 'Ficha assinada')
  }}>
    <div><h3>{nomeMaquina(m?.tipo)}{m?.modelo && `, ${m.modelo}`}</h3><p className="suave p">{dtAno(h.data)}, horímetro {nu(h.inicial, 1)} a {nu(h.final!, 1)}</p><b className="num" style={{ fontSize: 28 }}>{horas(trabalhadas(h))}</b>{h.parada_horas > 0 && <p className="suave p">Mais {horas(h.parada_horas)} parada, {nomeMotivo(h.parada_motivo).toLowerCase()}</p>}</div>
    <div><h3>Termo de responsabilidade</h3><p className="suave">{TERMO[1]}</p></div>
    <div className="duas"><Campo r="Nome de quem assina"><input {...f.liga('nome')} maxLength={120} autoComplete="off" /></Campo><Campo r="CPF ou CNPJ (opcional)"><input {...f.liga('doc')} maxLength={20} autoComplete="off" /></Campo></div>
    <Quadro t={t} muda={setT} />
    {/* capture abre direto a câmera da frente; no computador, onde só dá para escolher arquivo, vale a hora da foto */}
    <div className="pilha" style={{ gap: 8 }}><label className="foto selfie">{u ? <img src={u} alt="Selfie de quem assinou" /> : <Icone n="camera" />}<span>{foto ? 'Selfie tirada. Tirar outra' : 'Tirar selfie de quem assinou'}</span><input type="file" accept="image/*" capture="user" onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; const velha = Date.now() - x.lastModified > 10 * 60000; setVelhaFoto(velha); setFoto(velha ? null : x) }} /></label>
      {velhaFoto && <p className="erro" role="alert">Essa foto é antiga. Tire a selfie agora, com a câmera.</p>}<p className="suave p">A foto comprova que o cliente estava presente ao assinar. Só o escritório e o operador deste dia podem ver.</p></div>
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
