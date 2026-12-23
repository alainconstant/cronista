-- Cronista: tablas para sincronizar entre tus equipos.
-- Se pega una vez en Supabase, en SQL Editor. Se puede volver a correr sin perder datos.
--
-- Cada fila pertenece a un usuario y solo ese usuario puede verla.
-- La app puede leer y agregar. No puede modificar ni borrar: el historial solo crece.

create table if not exists public.cronicas (
  duenio uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id     text not null,
  nombre text not null,
  creada timestamptz not null,
  primary key (duenio, id)
);

create table if not exists public.eventos (
  n        bigint generated always as identity,
  duenio   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cr       text not null,
  id       text not null,
  datos    jsonb not null,
  recibido timestamptz not null default now(),
  primary key (duenio, cr, id)
);
create index if not exists eventos_en_orden on public.eventos (duenio, cr, n);

create table if not exists public.documentos (
  n        bigint generated always as identity,
  duenio   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cr       text not null,
  huella   text not null,
  datos    jsonb not null,
  recibido timestamptz not null default now(),
  primary key (duenio, cr, huella)
);
create index if not exists documentos_en_orden on public.documentos (duenio, cr, n);

-- Dos equipos subiendo a la vez se atienden de a uno. Así el número de orden
-- nunca deja un hueco que el otro equipo pueda saltearse al bajar.
create or replace function public.cronista_de_a_uno() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('cronista:' || auth.uid()::text, 0));
  return null;
end $$;
revoke all on function public.cronista_de_a_uno() from public, anon, authenticated;
drop trigger if exists de_a_uno on public.eventos;
create trigger de_a_uno before insert on public.eventos for each statement execute function public.cronista_de_a_uno();
drop trigger if exists de_a_uno on public.documentos;
create trigger de_a_uno before insert on public.documentos for each statement execute function public.cronista_de_a_uno();

-- Permisos: nadie sin sesión; con sesión, solo leer y agregar.
revoke all on public.cronicas, public.eventos, public.documentos from anon, authenticated;
grant select, insert on public.cronicas, public.eventos, public.documentos to authenticated;

alter table public.cronicas   enable row level security;
alter table public.eventos    enable row level security;
alter table public.documentos enable row level security;

do $$
declare t text;
begin
  foreach t in array array['cronicas', 'eventos', 'documentos'] loop
    execute format('drop policy if exists "leer lo propio" on public.%I', t);
    execute format('drop policy if exists "agregar lo propio" on public.%I', t);
    execute format('create policy "leer lo propio" on public.%I for select to authenticated using ((select auth.uid()) = duenio)', t);
    execute format('create policy "agregar lo propio" on public.%I for insert to authenticated with check ((select auth.uid()) = duenio)', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Listo: las tablas de Cronista están creadas' as resultado;
