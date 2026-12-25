// Junta as regras do app e o envio em um arquivo só, pronto para o painel do Supabase ou para "supabase functions deploy avisos".
export default {
  input: 'servidor/funcao.ts',
  external: ['@supabase/supabase-js'],
  output: { file: 'supabase/functions/avisos/index.ts', format: 'esm', paths: { '@supabase/supabase-js': 'npm:@supabase/supabase-js@2' }, banner: '// Gerado por "npm run funcao" a partir de servidor/ e src/dominio/. Não edite aqui.' },
}
