import postgres from 'postgres';

declare global {
  // eslint-disable-next-line no-var
  var __sql: ReturnType<typeof postgres> | undefined;
  // eslint-disable-next-line no-var
  var __schemaReady: Promise<void> | undefined;
}

function makeClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return postgres(url, {
    max: 3,
    prepare: false, // required for Supabase's transaction pooler
    idle_timeout: 20,
    onnotice: () => {},
    ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : 'require',
  });
}

export const sql: ReturnType<typeof postgres> = globalThis.__sql ?? (globalThis.__sql = makeClient());

// The schema creates itself on first use, so there's no migration step to run.
const SCHEMA = `
create table if not exists crews (
  id serial primary key,
  name text not null,
  color text not null default '#2563eb',
  notion_name text,
  google_calendar_id text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id serial primary key,
  name text not null,
  phone text not null unique,
  password_hash text not null,
  role text not null check (role in ('admin','crew')),
  crew_id int references crews(id) on delete set null,
  lang text not null default 'en',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists clients (
  id serial primary key,
  notion_id text unique,
  name text not null,
  phone text,
  email text,
  address text,
  bedrooms numeric,
  bathrooms numeric,
  sqft numeric,
  payment_pref text,
  notes text,
  status text,
  tag text,
  assigned_crew_id int references crews(id) on delete set null,
  notion_edited_at timestamptz,
  notion_dirty boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id serial primary key,
  notion_id text unique,
  client_id int references clients(id) on delete set null,
  crew_id int references crews(id) on delete set null,
  offered_to_crew_id int references crews(id) on delete set null,
  status text not null default 'requested'
    check (status in ('requested','suggested','scheduled','in_progress','completed','cancelled')),
  starts_at timestamptz,
  duration_min int not null default 180,
  clean_type text,
  address text,
  addons text,
  price numeric,
  pay_min numeric,
  pay_max numeric,
  cleaner_pay numeric,
  started_at timestamptz,
  finished_at timestamptz,
  hours numeric,
  google_event_id text,
  google_calendar_id text,
  notion_edited_at timestamptz,
  notion_dirty boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists job_suggestions (
  id serial primary key,
  job_id int not null references jobs(id) on delete cascade,
  crew_id int references crews(id) on delete set null,
  slots timestamptz[] not null,
  note text,
  texted_client boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists personal_events (
  id serial primary key,
  crew_id int not null references crews(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  duration_min int not null default 120,
  repeat text not null default 'none' check (repeat in ('none','weekly','biweekly','monthly')),
  address text,
  notes text,
  google_event_id text,
  google_calendar_id text,
  created_by int references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists photos (
  id serial primary key,
  job_id int not null references jobs(id) on delete cascade,
  storage_path text,
  data bytea,
  mime text not null default 'image/jpeg',
  uploaded_by int references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists activity (
  id serial primary key,
  at timestamptz not null default now(),
  kind text not null,
  message text not null,
  job_id int references jobs(id) on delete set null,
  crew_id int references crews(id) on delete set null,
  seen boolean not null default false
);

create table if not exists settings (
  key text primary key,
  value jsonb
);

create table if not exists bookings (
  id serial primary key,
  status text not null default 'pending'
    check (status in ('pending','approved','declined','auto_sent','auto_scheduled')),
  client_id int references clients(id) on delete set null,
  is_new_client boolean not null default true,
  name text not null,
  phone text not null,
  email text,
  address text,
  service text,
  size text,
  clean_type text,
  frequency text,
  addons jsonb,
  addons_text text,
  notes text,
  payment_pref text,
  price numeric,
  duration_min int not null,
  starts_at timestamptz not null,
  crew_id int references crews(id) on delete set null,
  job_id int references jobs(id) on delete set null,
  decline_reason text,
  client_confirmed_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

alter table jobs add column if not exists source text not null default 'admin';
alter table bookings add column if not exists notion_id text;
alter table jobs add column if not exists booking_id int references bookings(id) on delete set null;

create table if not exists push_subs (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists bookings_status_idx on bookings(status, starts_at);
create index if not exists jobs_starts_idx on jobs(starts_at);
create index if not exists jobs_status_idx on jobs(status);
create index if not exists activity_at_idx on activity(at desc);
`;

export function ensureSchema() {
  if (!globalThis.__schemaReady) {
    globalThis.__schemaReady = sql.unsafe(SCHEMA).then(() => undefined).catch((e) => {
      globalThis.__schemaReady = undefined;
      throw e;
    });
  }
  return globalThis.__schemaReady;
}

export async function getSetting<T = any>(key: string): Promise<T | null> {
  await ensureSchema();
  const rows = await sql`select value from settings where key = ${key}`;
  return rows.length ? (rows[0].value as T) : null;
}

export async function setSetting(key: string, value: any) {
  await ensureSchema();
  await sql`insert into settings (key, value) values (${key}, ${sql.json(value)})
    on conflict (key) do update set value = excluded.value`;
}
