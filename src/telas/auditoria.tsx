import { useEffect, useState } from 'react'
import { T } from '../ajuda'
import { TABELAS, conferir, doQue, mudancas, nomeCampo, valorCampo, type Laudo } from '../dominio/auditoria'
import { PAPEIS, type FiltroAuditoria, type Papel, type Registro } from '../dominio/tipos'
import { Campo, Icone, nu, useApp } from '../ui'
import { VoltaMais } from './mais'

const hora = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const FEZ = { incluiu: 'incluiu', alterou: 'alterou', apagou: 'apagou', entrou: 'entrou no app' }
const quem = (r: Registro) => r.nome ?? (r.quem ? 'Pessoa sem cadastro' : r.origem === 'instalação' ? 'Início do registro' : 'Sistema')

/** Tudo que foi feito no app: quem, quando, o antes e o depois. Só leitura, para todos. */
export function Auditoria() {
  const { d, api } = useApp(), [f, setF] = useState<FiltroAuditoria>({}), [xs, setXs] = useState<Registro[] | null>(null), [mais, setMais] = useState(false), [erro, setErro] = useState(''), [indo, setIndo] = useState(false), [parte, setParte] = useState<number | null>(null), [laudo, setLaudo] = useState<Laudo | null>(null), [gente, setGente] = useState<Map<string, string>>(new Map())
  const junta = (l: Registro[]) => setGente(g => { const n = new Map(g); for (const r of l) if (r.quem) n.set(r.quem, quem(r)); return n })
  useEffect(() => { let vivo = true; setErro(''); setXs(null); api.auditoria(f).then(l => { if (vivo) { setXs(l); setMais(l.length === 60); junta(l) } }, e => { if (vivo) setErro(e.message) }); return () => { vivo = false } }, [f, api])
  const segue = async () => { setIndo(true); setErro(''); try { const l = await api.auditoria({ ...f, antes: xs!.at(-1)!.id }); setXs([...xs!, ...l]); setMais(l.length === 60); junta(l) } catch (e) { setErro((e as Error).message) } setIndo(false) }
  const confere = async () => { setLaudo(null); setErro(''); setParte(0); try { setLaudo(await conferir(api, setParte)) } catch (e) { setErro((e as Error).message) } setParte(null) }
  const por = (k: keyof FiltroAuditoria) => (e: { target: { value: string } }) => setF(a => ({ ...a, [k]: e.target.value || undefined }))
  return <><VoltaMais /><div className="linha entre"><T k="auditoria" t="Auditoria" /><button className="bt" disabled={parte != null} onClick={() => void confere()}>{parte != null ? <span className="gira" /> : <Icone n="ok" />}{parte ? `Conferindo ${Math.round(parte * 100)}%` : 'Conferir integridade'}</button></div>
    <p className="suave p">Cada ação fica gravada com autor, data e hora. Ninguém altera nem apaga pelo app: nem administrador, nem inteligência artificial.</p>
    {laudo && (laudo.ok ? <p className="nota bem" role="status"><b>Registro íntegro.</b> {nu(laudo.total)} ações conferidas, uma a uma{laudo.desde ? ', e iguais ao que este aparelho já tinha guardado' : ''}.</p> : <div className="nota forte" role="alert"><b>O registro não confere.</b>{laudo.problemas.map(p => <p key={p}>{p}</p>)}<p>Guarde esta tela e procure quem cuida do banco de dados.</p></div>)}
    <section className="papel pilha"><div className="quatro"><Campo r="Pessoa"><select value={f.quem ?? ''} onChange={por('quem')}><option value="">Todas</option>{[...gente].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo><Campo r="O quê"><select value={f.tabela ?? ''} onChange={por('tabela')}><option value="">Tudo</option>{Object.entries(TABELAS).sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo><Campo r="De"><input type="date" value={f.de ?? ''} onChange={por('de')} /></Campo><Campo r="Até"><input type="date" value={f.ate ?? ''} onChange={por('ate')} /></Campo></div></section>
    {erro && <p className="erro" role="alert">{erro}</p>}
    <section className="papel auditoria">{!xs ? !erro && <p className="suave"><span className="gira" /> Abrindo o registro</p> : xs.map(r => { const m = r.operacao === 'entrou' ? [] : mudancas(r), de = doQue(r, d); return <details key={r.id}><summary><i className={'op ' + r.operacao} aria-hidden /><div><p><b>{quem(r)}</b> {FEZ[r.operacao]} {r.operacao !== 'entrou' && <>{(TABELAS[r.tabela] ?? r.tabela).toLowerCase()}{de && <b> {de}</b>}</>}</p><p className="suave p">{hora(r.em)}{r.papel && `, ${PAPEIS[r.papel as Papel]?.toLowerCase() ?? r.papel}`}{r.origem === 'banco' && ', direto no banco'}</p></div>{r.n && <small className="suave num">nº {r.n}</small>}</summary>
        {m.length > 0 && <div className="rola"><table><tbody>{m.map(x => <tr key={x.k}><td className="suave">{nomeCampo(x.k)}</td>{r.operacao === 'alterou' ? <><td><s>{valorCampo(x.k, x.antes, d)}</s></td><td><b>{valorCampo(x.k, x.depois, d)}</b></td></> : <td colSpan={2}>{valorCampo(x.k, x.depois ?? x.antes, d)}</td>}</tr>)}</tbody></table></div>}</details> })}
      {xs && !xs.length && <p className="suave">Nada encontrado com estes filtros.</p>}{mais && <button className="bt" disabled={indo} onClick={() => void segue()}>Mostrar mais</button>}</section></>
}
