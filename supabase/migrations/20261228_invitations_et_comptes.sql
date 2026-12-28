-- 1. Profil : civilité, signature et en-têtes propres à chaque praticien
alter table public.praticiens add column if not exists siret text;
alter table public.praticiens add column if not exists entetes jsonb not null default '{}'::jsonb;
alter table public.praticiens add constraint praticiens_entetes_taille check (length(entetes::text) < 1600000);
alter table public.cabinets add column if not exists telephone text;
alter table public.praticiens add column if not exists civilite text;
alter table public.praticiens add column if not exists signature text;
alter table public.praticiens add constraint praticiens_signature_taille check (signature is null or (signature like 'data:image/%' and length(signature) < 500000));
alter table public.praticiens alter column retrocession set default 100;

-- 2. Droits particuliers : qui peut inviter, qui envoie depuis la boîte mail du serveur
create table public.acces (
  praticien_id uuid primary key references auth.users(id) on delete cascade,
  admin boolean not null default false,
  envoi_email boolean not null default false
);
alter table public.acces enable row level security;
create policy acces_lecture on public.acces for select to authenticated using (auth.uid() = praticien_id);
revoke all on public.acces from anon, authenticated;
grant select on public.acces to authenticated;

-- 3. Invitations : un lien, une personne, 14 jours
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  pour text,
  cree_par uuid not null references auth.users(id) on delete cascade,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '14 days',
  utilisee_le timestamptz,
  utilisee_par uuid references auth.users(id) on delete set null
);
alter table public.invitations enable row level security;
create policy invitations_lecture on public.invitations for select to authenticated
  using (auth.uid() = cree_par and exists (select 1 from public.acces a where a.praticien_id = auth.uid() and a.admin));
create policy invitations_annuler on public.invitations for delete to authenticated
  using (auth.uid() = cree_par and utilisee_le is null and exists (select 1 from public.acces a where a.praticien_id = auth.uid() and a.admin));
revoke all on public.invitations from anon, authenticated;
grant select, delete on public.invitations to authenticated;

create or replace function public.creer_invitation(p_pour text default null) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text;
begin
  if not exists (select 1 from acces a where a.praticien_id = auth.uid() and a.admin) then raise exception 'Non autorisé'; end if;
  v := upper(encode(gen_random_bytes(10), 'hex'));
  insert into invitations (code, pour, cree_par) values (v, nullif(left(trim(coalesce(p_pour, '')), 80), ''), auth.uid());
  return v;
end $$;
revoke execute on function public.creer_invitation(text) from public, anon;
grant execute on function public.creer_invitation(text) to authenticated;

create or replace function public.invitation_valide(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from invitations where code = upper(trim(p_code)) and utilisee_le is null and expire_le > now())
$$;
revoke execute on function public.invitation_valide(text) from public;
grant execute on function public.invitation_valide(text) to anon, authenticated, service_role;

-- 4. Création de compte : seulement avec une invitation valable et un RPPS de podologue
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from rpps_podologues where rpps::text = trim(coalesce(new.raw_user_meta_data->>'rpps', ''))) then raise exception 'RPPS_INCONNU'; end if;
  update invitations set utilisee_le = now(), utilisee_par = new.id
   where code = upper(trim(coalesce(new.raw_user_meta_data->>'invitation', ''))) and utilisee_le is null and expire_le > now();
  if not found then raise exception 'INVITATION_INVALIDE'; end if;
  insert into praticiens (id, email, nom, prenom, rpps, civilite, theme)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nom', ''), coalesce(new.raw_user_meta_data->>'prenom', ''),
          trim(new.raw_user_meta_data->>'rpps'), nullif(new.raw_user_meta_data->>'civilite', ''), 'nuit')
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 5. Cette règle laissait n'importe qui créer une fiche praticien
drop policy if exists allow_insert_on_signup on public.praticiens;

-- 6. Compte d'Arthur : administrateur, et ce qui était écrit dans le code (seulement les cases vides)
insert into public.acces (praticien_id, admin, envoi_email) values ('2c47fb41-facf-4f3a-b3f8-59c86e4145d2', true, true);
update public.praticiens set civilite = 'M.' where id = '2c47fb41-facf-4f3a-b3f8-59c86e4145d2' and civilite is null;
update public.cabinets set telephone = '06 89 40 51 05' where praticien_id = '2c47fb41-facf-4f3a-b3f8-59c86e4145d2' and nom = 'Saint-Denis' and telephone is null;
update public.cabinets set telephone = '06 49 77 80 38' where praticien_id = '2c47fb41-facf-4f3a-b3f8-59c86e4145d2' and nom = 'Livry-Gargan' and telephone is null;
