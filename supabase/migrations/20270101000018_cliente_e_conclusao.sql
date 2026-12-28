-- O cliente, com CPF ou CNPJ, é informado antes de o operador sair. Para concluir a obra, todos os dias precisam da assinatura e da selfie dele.
create function privado.guarda_obra_cliente() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_dias int; v_faltam int;
begin
  if new.status = 'cancelada' then return new; end if;
  if (tg_op = 'INSERT' or new.cliente_id is distinct from old.cliente_id or new.status is distinct from old.status)
    and not exists (select 1 from public.clientes where id = new.cliente_id and documento is not null) then raise exception 'Falta o cliente com CPF ou CNPJ nesta obra. Complete o cadastro da obra.'; end if;
  if new.status = 'concluida' and (tg_op = 'INSERT' or old.status <> 'concluida') then
    select count(*), count(*) filter (where a.dia_id is null) into v_dias, v_faltam from public.obra_horas h join public.obra_maquinas m on m.id = h.obra_maquina_id
      left join public.obra_assinaturas a on a.dia_id = h.id and a.inicial = h.inicial and a.final = h.final where m.obra_id = new.id;
    if v_dias = 0 then raise exception 'Esta obra ainda não tem horas registradas.'; end if;
    if v_faltam > 0 then raise exception 'Para concluir, falta a assinatura com selfie do cliente em % dia(s).', v_faltam; end if;
  end if;
  return new;
end $$;
create trigger obra_cliente before insert or update on obras for each row execute function privado.guarda_obra_cliente();
create function privado.guarda_documento() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.documento is null and old.documento is not null and exists (select 1 from public.obras where cliente_id = new.id and status in ('planejada', 'em_andamento')) then raise exception 'Este cliente tem obra aberta. O CPF ou CNPJ não pode ficar vazio.'; end if;
  return new;
end $$;
create trigger documento_guarda before update on clientes for each row execute function privado.guarda_documento();
revoke all on function privado.guarda_obra_cliente(), privado.guarda_documento() from public, anon, authenticated;

-- O atendimento não edita clientes, mas completa o que falta ao criar a obra. O que já existe não muda.
create function public.completar_cliente(p_id uuid, p_documento text, p_telefone text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.eh_admin() or privado.eh_atendimento()) then raise exception 'Sem acesso' using errcode = '42501'; end if;
  update public.clientes set documento = coalesce(documento, nullif(p_documento, '')), telefone = coalesce(telefone, nullif(btrim(p_telefone), '')) where id = p_id;
  if not found then raise exception 'Cliente não encontrado.'; end if;
end $$;
-- O operador vê quem é o cliente das obras dele, sem prazo nem outros clientes.
create function public.clientes_das_minhas_obras() returns table (id uuid, nome text, documento text, telefone text, endereco text) language sql stable security definer set search_path = '' as $$
  select distinct c.id, c.nome, c.documento, c.telefone, c.endereco from public.obras o join public.clientes c on c.id = o.cliente_id
  where privado.meu_motorista() is not null and o.status <> 'cancelada' and privado.minha_obra(o.id)
$$;

-- Uma assinatura vale para todos os dias que a pessoa conferiu na tela. O nome e o documento vêm do cadastro.
drop function public.assinar_dia(uuid, text, text, text, numeric, numeric, text, timestamptz);
create function public.assinar_dias(p_dias jsonb, p_traco text, p_selfie text, p_em timestamptz default now()) returns void language plpgsql security definer set search_path = '' as $$
declare x jsonb; h public.obra_horas; c public.clientes; v_obra uuid; v_mot uuid; v_ant uuid; v_ok boolean := false;
begin
  if jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) not between 1 and 100 then raise exception 'Confira os dias.'; end if;
  for x in select * from jsonb_array_elements(p_dias) loop
    select * into h from public.obra_horas where id = (x ->> 'id')::uuid for update;
    if not found or not (privado.eh_admin() or coalesce(h.motorista_id = privado.meu_motorista(), false)) then raise exception 'Dia não encontrado. Fale com o escritório.' using errcode = '42501'; end if;
    select obra_id into v_obra from public.obra_maquinas where id = h.obra_maquina_id;
    if v_ant is null then v_ant := v_obra; v_mot := h.motorista_id; select k.* into c from public.obras o join public.clientes k on k.id = o.cliente_id where o.id = v_obra;
    elsif v_ant <> v_obra or v_mot <> h.motorista_id then raise exception 'Assine uma obra de cada vez.'; end if;
    if h.final is null then raise exception 'Encerre o dia antes de colher a assinatura.'; end if;
    if (x ->> 'inicial')::numeric is distinct from h.inicial or (x ->> 'final')::numeric is distinct from h.final then raise exception 'As horas de um dia mudaram. Confira com o cliente e colha a assinatura de novo.'; end if;
    continue when exists (select 1 from public.obra_assinaturas a where a.dia_id = h.id and a.inicial = h.inicial and a.final = h.final); -- reenvio
    if not v_ok then
      if c.id is null then raise exception 'Falta o cliente nesta obra. Fale com o escritório.'; end if;
      if p_selfie is null or p_selfie not like h.motorista_id::text || '/selfie-%' or not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_selfie) then raise exception 'Falta a selfie de quem assinou. Colha a assinatura de novo.'; end if;
      if not privado.eh_admin() and not privado.conta_uso('gasto', 200) then raise exception 'Muitos registros hoje. Fale com o escritório.'; end if;
      v_ok := true;
    end if;
    insert into public.obra_assinaturas (dia_id, nome, documento, traco, inicial, final, selfie, assinado_em)
      values (h.id, c.nome, c.documento, p_traco, h.inicial, h.final, p_selfie, case when p_em between now() - interval '30 days' and now() then p_em else now() end)
      on conflict (dia_id) do update set nome = excluded.nome, documento = excluded.documento, traco = excluded.traco, inicial = excluded.inicial, final = excluded.final, selfie = excluded.selfie, assinado_em = excluded.assinado_em;
  end loop;
end $$;
alter table obra_assinaturas drop constraint obra_assinaturas_nome_check, add constraint obra_assinaturas_nome_check check (length(nome) between 1 and 120);
revoke all on function public.completar_cliente(uuid, text, text), public.clientes_das_minhas_obras(), public.assinar_dias(jsonb, text, text, timestamptz) from public, anon;
grant execute on function public.completar_cliente(uuid, text, text), public.clientes_das_minhas_obras(), public.assinar_dias(jsonb, text, text, timestamptz) to authenticated;
