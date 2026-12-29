import { expect, it } from 'vitest'
import { alvoDaNota, difere, lerXml, notasDe, tipoArquivo } from './nota'
import type { NotaFiscal } from './tipos'

const CH = '41261211222333000181550010000012341000012345'
it('lê NF-e, com e sem prefixo, sem confundir o emitente com o cliente', () => {
  const nfe = (p = '') => `<?xml version="1.0"?><${p}nfeProc><${p}NFe><${p}infNFe Id="NFe${CH}" versao="4.00"><${p}ide><${p}nNF>1234</${p}nNF></${p}ide><${p}emit><${p}CNPJ>1</${p}CNPJ><${p}xNome>Pneus &amp; Cia</${p}xNome></${p}emit><${p}dest><${p}xNome>Cliente</${p}xNome></${p}dest><${p}total><${p}ICMSTot><${p}vProd>900.00</${p}vProd><${p}vNF>1234.50</${p}vNF></${p}ICMSTot></${p}total></${p}infNFe></${p}NFe></${p}nfeProc>`
  for (const p of ['', 'ns0:']) expect(lerXml(nfe(p))).toEqual({ chave: CH, numero: '1234', valor: 1234.5, emitente: 'Pneus & Cia' })
})
it('lê CT-e e nota de serviço; recusa outro XML', () => {
  expect(lerXml(`<cteProc><infCte Id="CTe${CH}"><nCT>77</nCT><vPrest><vTPrest>300.00</vTPrest></vPrest></infCte></cteProc>`)).toMatchObject({ chave: CH, numero: '77', valor: 300 })
  expect(lerXml('<CompNfse><Nfse><InfNfse><Numero>88</Numero><ValoresNfse><ValorLiquidoNfse>450.00</ValorLiquidoNfse></ValoresNfse><PrestadorServico><RazaoSocial>Oficina</RazaoSocial></PrestadorServico></InfNfse></Nfse></CompNfse>')).toEqual({ chave: null, numero: '88', valor: 450, emitente: 'Oficina' })
  expect(lerXml('<gpx><trk>1</trk></gpx>')).toBeNull(); expect(lerXml('não é xml')).toBeNull()
})
it('tipo do arquivo, alvo e diferença de valor', () => {
  expect([tipoArquivo('NOTA.PDF', ''), tipoArquivo('a.xml', 'text/xml'), tipoArquivo('IMG', 'image/png'), tipoArquivo('x.docx', 'application/msword')]).toEqual(['pdf', 'xml', 'imagem', null])
  const n = (id: string, alvo: string) => ({ id, ...alvoDaNota(alvo) }) as NotaFiscal, ns = [n('1', 'l1'), n('2', 'obra:g1'), n('3', 'compra:m1')]
  expect(['l1', 'obra:g1', 'compra:m1', 'g1'].map(x => notasDe(ns, x).map(y => y.id))).toEqual([['1'], ['2'], ['3'], []])
  expect([difere({ valor: 100 }, 100), difere({ valor: 100 }, 90), difere({ valor: 300 }, 100, true), difere({ valor: 80 }, 100, true), difere({ valor: null }, 5)]).toEqual([false, true, false, true, false])
})
