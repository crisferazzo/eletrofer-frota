import { Icone } from './icones'
import { zap } from './pdf'

/** Ligar e WhatsApp à vista, sem depender de gesto. */
export const Contato = ({ nome, telefone }: { nome: string; telefone?: string | null }) => telefone
  ? <div className="acoes-l contato"><a className="bt" href={`tel:${telefone.replace(/[^\d+]/g, '')}`} aria-label={`Ligar para ${nome}`}><Icone n="fone" />Ligar</a><a className="bt" href={zap('', telefone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${nome}`}><Icone n="enviar" />WhatsApp</a></div>
  : null
