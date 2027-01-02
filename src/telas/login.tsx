import { useState, type FormEvent } from 'react'
import type { Api } from '../dados/api'
import { LogoInterativa } from '../logo'

const G = <svg viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" /><path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" /><path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24s.92 7.540 2.560 10.780l7.970-6.190z" /><path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" /></svg>
const Gira = <span className="gira" />

export function Login({ api, semAcesso }: { api: Api; semAcesso: boolean }) {
  const [email, setEmail] = useState(''), [codigo, setCodigo] = useState(''), [passo, setPasso] = useState<'portas' | 'email' | 'codigo'>('portas')
  const [erro, setErro] = useState(''), [indo, setIndo] = useState('')
  const vai = async (q: string, f: () => Promise<void>) => { if (indo) return; setErro(''); setIndo(q); try { await f() } catch (e) { setErro((e as Error).message); setCodigo(''); navigator.vibrate?.([30, 40, 30]) } finally { setIndo('') } }
  const demoEspera = () => api.demo ? new Promise<void>(r => setTimeout(r, 900)) : Promise.resolve()
  const quem = email.trim().toLowerCase()
  const enviar = (e?: FormEvent) => { e?.preventDefault(); if (!/^\S+@\S+\.\S+$/.test(quem)) return setErro('Digite um e-mail válido.'); void vai('email', async () => { await demoEspera(); await api.enviarCodigo(quem); setCodigo(''); setPasso('codigo') }) }
  const digita = (v: string) => { const c = v.replace(/\D/g, '').slice(0, 6); setCodigo(c); setErro(''); if (c.length === 6) void vai('codigo', async () => { await demoEspera(); await api.validarCodigo(quem, c) }) }
  const volta = (p: typeof passo) => { setPasso(p); setErro('') }
  return <main className="entrada">
    <LogoInterativa indo={!!indo} />
    <div className="portas">
      {semAcesso ? <><p style={{ textAlign: 'center' }}>Este e-mail ainda não foi liberado. Peça ao administrador da frota para cadastrá-lo.</p><button className="bt g" onClick={() => api.sair()}>Entrar com outro e-mail</button></>
        : passo === 'portas' ? <><button className="bt g claro" onClick={() => vai('google', async () => { await demoEspera(); await api.entrarGoogle() })}>{indo === 'google' ? Gira : G}Entrar com Google</button><button className="bt g" onClick={() => volta('email')}>Entrar com e-mail</button></>
        : passo === 'email' ? <form onSubmit={enviar} noValidate><input id="email" type="email" aria-label="Seu e-mail" placeholder="Seu e-mail *" autoComplete="email" autoFocus value={email} onChange={e => { setEmail(e.target.value); setErro('') }} /><button className="bt g claro">{indo ? Gira : null}Receber código</button><button type="button" className="bt txt" onClick={() => volta('portas')}>Voltar</button></form>
        : <form onSubmit={e => e.preventDefault()}><p style={{ textAlign: 'center' }}>{api.demo ? 'Demonstração: digite 6 números quaisquer' : `Enviamos um e-mail para ${email}. Digite o código ou toque no link, neste mesmo aparelho e navegador.`}</p>
          <div className="cod"><input id="codigo" aria-label="Código de 6 números" inputMode="numeric" autoComplete="one-time-code" autoFocus value={codigo} onChange={e => digita(e.target.value)} />{[0, 1, 2, 3, 4, 5].map(i => <span key={i} aria-hidden className={codigo[i] ? 'cheio' : i === codigo.length ? 'vez' : ''}>{codigo[i]}</span>)}</div>
          <div className="linha entre"><button type="button" className="bt txt" onClick={() => volta('email')}>Trocar e-mail</button><button type="button" className="bt txt" onClick={() => enviar()}>Enviar outro</button></div></form>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {api.demo && passo === 'portas' && <div className="proto">Protótipo:<button className="bt txt" onClick={() => api.entrarDemo!('admin')}>Administrador</button><button className="bt txt" onClick={() => api.entrarDemo!('atendimento')}>Atendimento</button><button className="bt txt" onClick={() => api.entrarDemo!('motorista')}>Motorista</button></div>}
    </div>
  </main>
}
