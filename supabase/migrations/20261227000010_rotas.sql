-- Rota escolhida para a viagem, para abrir no mapa mesmo sem sinal. Tabela à parte: o desenho é grande e só as viagens abertas carregam o seu.
create table viagem_rotas (
  viagem_id uuid primary key references viagens on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  km int not null check (km between 1 and 9000),
  minutos int not null check (minutos between 1 and 20000),
  tem_pedagio boolean not null default false,
  linha text not null check (char_length(linha) between 4 and 24000), -- polilinha codificada, 5 casas
  em timestamptz not null default now()
);

-- O motorista escolhe a rota das viagens dele que ainda não terminaram.
create function privado.minha_viagem_aberta(p_viagem uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.viagens v where v.id = p_viagem and v.motorista_id = privado.meu_motorista() and v.status in ('planejada', 'em_andamento'))
$$;
revoke all on function privado.minha_viagem_aberta(uuid) from public, anon;
grant execute on function privado.minha_viagem_aberta(uuid) to authenticated;

alter table viagem_rotas enable row level security;
revoke all on viagem_rotas from anon, authenticated;
grant select, insert, update, delete on viagem_rotas to authenticated;
create policy admin_tudo on viagem_rotas for all to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy motorista_le_rota on viagem_rotas for select to authenticated using (privado.viagem_minha(viagem_id, null));
create policy motorista_poe_rota on viagem_rotas for insert to authenticated with check (privado.minha_viagem_aberta(viagem_id));
create policy motorista_troca_rota on viagem_rotas for update to authenticated using (privado.minha_viagem_aberta(viagem_id)) with check (privado.minha_viagem_aberta(viagem_id));

-- Mudou o trajeto ou o caminhão: a rota antiga não serve mais (outra altura, outro peso).
create function privado.limpa_rota() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.viagem_rotas where viagem_id = new.id;
  return null;
end $$;
revoke all on function privado.limpa_rota() from public, anon, authenticated;
create trigger rota_velha after update on viagens for each row
  when ((new.origem, new.destino, new.caminhao_id) is distinct from (old.origem, old.destino, old.caminhao_id)) execute function privado.limpa_rota();
