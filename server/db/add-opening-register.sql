CREATE TABLE IF NOT EXISTS opening_register (
  id bigserial PRIMARY KEY,
  residence_id text NOT NULL REFERENCES residences(id),
  area text NOT NULL CHECK (area IN ('hotel','cafe')),
  stage text NOT NULL CHECK (stage IN ('before','opening','after','control')),
  kind text NOT NULL CHECK (kind IN ('task','document','purchase')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  category text NOT NULL CHECK (length(category) BETWEEN 1 AND 100),
  owner_id bigint NOT NULL REFERENCES users(id),
  assignee_id bigint REFERENCES users(id),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','active','review','done','na')),
  due_on date,
  renew_on date,
  details jsonb NOT NULL DEFAULT '{}',
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS opening_register_residence_idx ON opening_register(residence_id,stage,kind,id);
CREATE TABLE IF NOT EXISTS opening_register_history (
  card_id bigint NOT NULL REFERENCES opening_register(id),
  revision integer NOT NULL,
  actor_id bigint NOT NULL REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL,
  PRIMARY KEY(card_id,revision)
);
CREATE TABLE IF NOT EXISTS opening_register_reminders (
  card_id bigint NOT NULL REFERENCES opening_register(id),
  user_id bigint NOT NULL REFERENCES users(id),
  kind text NOT NULL,
  deadline date NOT NULL,
  PRIMARY KEY(card_id,user_id,kind,deadline)
);

CREATE TABLE IF NOT EXISTS opening_sign_tasks (
  residence_id text NOT NULL REFERENCES residences(id),
  area text NOT NULL CHECK (area IN ('hotel','cafe')),
  task_id bigint NOT NULL UNIQUE REFERENCES work_tasks(id),
  PRIMARY KEY(residence_id,area)
);
