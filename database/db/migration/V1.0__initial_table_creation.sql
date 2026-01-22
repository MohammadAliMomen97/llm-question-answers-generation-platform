-- V1.0__initial_table_creation.sql (fixed order + missing functions)

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ===== Helper trigger functions (must exist before triggers) =====
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END$$;

CREATE OR REPLACE FUNCTION set_password_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.password_updated_at := now();
  RETURN NEW;
END$$;

-- ===== Core tables =====
CREATE TABLE IF NOT EXISTS app_role (
  id SMALLSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL CHECK (code ~ '^[a-z_]+$'),
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_user (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  first_name CITEXT NOT NULL,
  last_name  CITEXT NOT NULL,
  CONSTRAINT uq_user_name UNIQUE (first_name, last_name),

  username CITEXT UNIQUE,
  email    CITEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role_id SMALLINT NOT NULL REFERENCES app_role(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  password_updated_at TIMESTAMPTZ,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_user_role ON app_user(role_id);
CREATE INDEX IF NOT EXISTS idx_app_user_active ON app_user(is_active);
CREATE INDEX IF NOT EXISTS idx_app_user_username_active ON app_user(username) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS login_event (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  attempted_name CITEXT NOT NULL,
  success BOOLEAN NOT NULL,
  ip_address INET,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_event_user ON login_event(user_id);
CREATE INDEX IF NOT EXISTS idx_login_event_time ON login_event(occurred_at);

CREATE TABLE IF NOT EXISTS prompt_kind (
  id SMALLSERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL CHECK (code ~ '^[a-z_]+$'),
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_api_credential (
  user_id    UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  provider   TEXT NOT NULL CHECK (provider IN ('openai','gemini','xai','deepseek', 'llama')),
  key_ciphertext BYTEA NOT NULL,
  last4      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS prompt (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body  TEXT NOT NULL,
  kind_id SMALLINT NOT NULL REFERENCES prompt_kind(id),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_prompt_title UNIQUE (title)
);

CREATE INDEX IF NOT EXISTS idx_prompt_kind    ON prompt(kind_id);
CREATE INDEX IF NOT EXISTS idx_prompt_updated ON prompt(updated_at);
CREATE INDEX IF NOT EXISTS idx_prompt_public  ON prompt(is_public);
CREATE INDEX IF NOT EXISTS idx_prompt_owner   ON prompt(created_by);

CREATE TABLE IF NOT EXISTS example_file (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename TEXT NOT NULL,
  rel_path TEXT NOT NULL,
  mime_type TEXT,
  size_bytes BIGINT,
  checksum_sha1 TEXT,

  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rel_path, filename)
);

CREATE INDEX IF NOT EXISTS idx_example_file_discovered ON example_file(discovered_at);
CREATE INDEX IF NOT EXISTS idx_example_file_public     ON example_file(is_public);
CREATE INDEX IF NOT EXISTS idx_example_file_owner      ON example_file(created_by);

CREATE TABLE IF NOT EXISTS password_reset_token (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'reset',
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  CONSTRAINT uq_active_token UNIQUE (user_id, token_hash)
);

CREATE INDEX IF NOT EXISTS idx_prt_user_expires ON password_reset_token(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_prt_unused       ON password_reset_token(used_at) WHERE used_at IS NULL;

CREATE TABLE IF NOT EXISTS user_audit (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  actor_id UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('create','update','deactivate','reactivate','delete')),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  before_data JSONB,
  after_data  JSONB
);

-- Seed a session GUC for auditing (safe if already present)
DO $$
BEGIN
  PERFORM 1 FROM pg_settings WHERE name = 'app.current_actor';
  IF NOT FOUND THEN
    PERFORM set_config('app.current_actor', '', true);
  END IF;
END$$;

-- Audit function (create after user_audit exists)
CREATE OR REPLACE FUNCTION audit_app_user_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_actor UUID;
BEGIN
  v_actor := NULLIF(current_setting('app.current_actor', true), '')::uuid;
  INSERT INTO user_audit(user_id, actor_id, action, before_data, after_data)
  VALUES (NEW.id, v_actor, 'update', to_jsonb(OLD), to_jsonb(NEW));
  RETURN NEW;
END$$;

CREATE TABLE IF NOT EXISTS generation_job (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NULL REFERENCES app_user(id) ON DELETE SET NULL,

  source_type TEXT NOT NULL CHECK (source_type IN ('file','text')),
  source_file_id UUID NULL REFERENCES example_file(id) ON DELETE SET NULL,
  source_text TEXT NULL,

  prompt_id UUID NULL REFERENCES prompt(id) ON DELETE SET NULL,
  system_suffix TEXT,
  is_harder BOOLEAN NOT NULL DEFAULT FALSE,

  model_generate TEXT NOT NULL,
  model_check    TEXT NOT NULL,

  status TEXT NOT NULL DEFAULT 'completed',
  output_rel_path TEXT,
  output_filename TEXT,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_generation_job_created_by ON generation_job(created_by);
CREATE INDEX IF NOT EXISTS idx_generation_job_status     ON generation_job(status);
CREATE INDEX IF NOT EXISTS idx_generation_job_prompt     ON generation_job(prompt_id);
CREATE INDEX IF NOT EXISTS idx_generation_job_file       ON generation_job(source_file_id);

-- ===== Triggers (created after functions & tables exist) =====
CREATE TRIGGER t_app_user_updated
BEFORE UPDATE ON app_user
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER t_app_user_pw_changed
BEFORE UPDATE OF password_hash ON app_user
FOR EACH ROW EXECUTE FUNCTION set_password_updated_at();

CREATE TRIGGER t_prompt_updated
BEFORE UPDATE ON prompt
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER t_example_file_updated
BEFORE UPDATE ON example_file
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER t_generation_job_updated
BEFORE UPDATE ON generation_job
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER t_app_user_audit_update
AFTER UPDATE ON app_user
FOR EACH ROW EXECUTE FUNCTION audit_app_user_update();
