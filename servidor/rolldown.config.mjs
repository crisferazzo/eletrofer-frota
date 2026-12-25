// Junta as regras do app e cada função em um arquivo só, pronto para o painel do Supabase ou para "supabase functions deploy".
const uma = (input, nome) => ({
  input, external: ['@supabase/supabase-js'],
  output: { file: `supabase/functions/${nome}/index.ts`, format: 'esm', paths: { '@supabase/supabase-js': 'npm:@supabase/supabase-js@2' }, banner: '// Gerado por "npm run funcao" a partir de servidor/ e src/dominio/. Não edite aqui.' },
})
export default [uma('servidor/funcao.ts', 'avisos'), uma('servidor/funcao-rotas.ts', 'rotas')]
