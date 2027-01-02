import { readFileSync } from 'node:fs'

// A mesma versão testada aqui: sem número fixo, cada publicação poderia trazer código novo sem ninguém ver
const versao = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/@supabase/supabase-js'].version

// Junta as regras do app e cada função em um arquivo só, pronto para o painel do Supabase ou para "supabase functions deploy".
const uma = (input, nome) => ({
  input, external: ['@supabase/supabase-js'],
  output: { file: `supabase/functions/${nome}/index.ts`, format: 'esm', paths: { '@supabase/supabase-js': `npm:@supabase/supabase-js@${versao}` }, banner: '// Gerado por "npm run funcao" a partir de servidor/ e src/dominio/. Não edite aqui.' },
})
export default [uma('servidor/funcao.ts', 'avisos'), uma('servidor/funcao-rotas.ts', 'rotas'), uma('servidor/funcao-copia.ts', 'copia')]
