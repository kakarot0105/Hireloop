create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  company text,
  role text,
  score text,
  status text default 'Evaluada',
  job_description text,
  evaluation_report text,
  cv_content text,
  created_at timestamptz default now()
);

create index if not exists applications_user_id_idx on applications(user_id);
