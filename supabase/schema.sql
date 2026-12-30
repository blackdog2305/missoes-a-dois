-- Missões a Dois — Schema Supabase com acesso restrito às 2 contas do casal (RLS)
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase gratuito.

create extension if not exists pgcrypto;

-- Tabela do casal (máximo estrito de 2 pessoas: partner_a_id e partner_b_id)
create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_code text unique not null,
  partner_a_id uuid not null references auth.users(id) on delete cascade,
  partner_b_id uuid references auth.users(id) on delete set null,
  partner_a_name text not null default 'Ela',
  partner_b_name text not null default 'Ele',
  created_at timestamptz not null default now()
);

-- Tabela de missões sincronizadas
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  details text not null default '',
  due_date date,
  status text not null default 'nova'
    check (status in ('nova', 'aceita', 'aguardando_confirmacao', 'concluida')),
  proof_photo_path text,
  proof_note text not null default '',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz
);

create index if not exists idx_missions_couple_created on public.missions (couple_id, created_at desc);

-- Helper: garante que só os 2 membros da sala acessem seus dados
create or replace function public.is_couple_member(target_couple uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couples c
    where c.id = target_couple
      and (c.partner_a_id = auth.uid() or c.partner_b_id = auth.uid())
  );
$$;

-- RPC segura para entrar em uma sala pelo código de convite (bloqueia 3ª pessoa!)
create or replace function public.join_couple_by_code(code text, display_name text)
returns public.couples
language plpgsql
security definer
set search_path = public
as $$
declare
  found_couple public.couples;
  clean_code text := upper(trim(code));
begin
  if auth.uid() is null then
    raise exception 'Faça login primeiro';
  end if;

  select * into found_couple
  from public.couples
  where invite_code = clean_code
  for update;

  if found_couple.id is null then
    raise exception 'Código não encontrado';
  end if;

  if found_couple.partner_a_id = auth.uid() or found_couple.partner_b_id = auth.uid() then
    return found_couple;
  end if;

  if found_couple.partner_b_id is not null then
    raise exception 'Essa sala já tem duas pessoas';
  end if;

  update public.couples
  set partner_b_id = auth.uid(),
      partner_b_name = coalesce(nullif(trim(display_name), ''), 'Ele')
  where id = found_couple.id
  returning * into found_couple;

  return found_couple;
end;
$$;

-- Habilita Row Level Security (RLS)
alter table public.couples enable row level security;
alter table public.missions enable row level security;

-- Políticas da tabela couples
drop policy if exists "couples_select_members" on public.couples;
create policy "couples_select_members"
  on public.couples for select
  using (partner_a_id = auth.uid() or partner_b_id = auth.uid());

drop policy if exists "couples_insert_owner" on public.couples;
create policy "couples_insert_owner"
  on public.couples for insert
  with check (partner_a_id = auth.uid() and partner_b_id is null);

drop policy if exists "couples_update_members" on public.couples;
create policy "couples_update_members"
  on public.couples for update
  using (partner_a_id = auth.uid() or partner_b_id = auth.uid())
  with check (partner_a_id = auth.uid() or partner_b_id = auth.uid());

-- Políticas da tabela missions (somente os 2 membros da sala)
drop policy if exists "missions_select_members" on public.missions;
create policy "missions_select_members"
  on public.missions for select
  using (public.is_couple_member(couple_id));

drop policy if exists "missions_insert_members" on public.missions;
create policy "missions_insert_members"
  on public.missions for insert
  with check (public.is_couple_member(couple_id) and created_by = auth.uid());

drop policy if exists "missions_update_members" on public.missions;
create policy "missions_update_members"
  on public.missions for update
  using (public.is_couple_member(couple_id))
  with check (public.is_couple_member(couple_id));

drop policy if exists "missions_delete_creator" on public.missions;
create policy "missions_delete_creator"
  on public.missions for delete
  using (public.is_couple_member(couple_id) and created_by = auth.uid());

-- Bucket privado para fotos de prova (máx. 5 MB, imagens apenas)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mission-proofs', 'mission-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Políticas de Storage: primeiro segmento do path = couple_id
drop policy if exists "proofs_select_members" on storage.objects;
create policy "proofs_select_members"
  on storage.objects for select
  using (
    bucket_id = 'mission-proofs'
    and auth.uid() is not null
    and public.is_couple_member((split_part(name, '/', 1))::uuid)
  );

drop policy if exists "proofs_insert_members" on storage.objects;
create policy "proofs_insert_members"
  on storage.objects for insert
  with check (
    bucket_id = 'mission-proofs'
    and auth.uid() is not null
    and public.is_couple_member((split_part(name, '/', 1))::uuid)
  );

-- Realtime para sincronizar missões na hora entre os dois celulares
alter publication supabase_realtime add table public.missions;
