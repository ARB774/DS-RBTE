CREATE TABLE IF NOT EXISTS project_cards (
  situation_id uuid PRIMARY KEY REFERENCES situations(id) ON DELETE CASCADE,
  revision_id uuid NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
  active_mode varchar(16) NOT NULL CHECK (active_mode IN ('tutor', 'assistant', 'adviser')),
  content jsonb NOT NULL,
  content_hash varchar(64) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS project_cards_revision_idx ON project_cards(revision_id);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS context_bundles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  situation_id uuid NOT NULL REFERENCES situations(id) ON DELETE CASCADE,
  revision_id uuid NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_mode varchar(16) NOT NULL CHECK (active_mode IN ('tutor', 'assistant', 'adviser')),
  mode_policy_version varchar(255) NOT NULL,
  documentation_release_id varchar(255) NOT NULL,
  purpose varchar(120) NOT NULL,
  interaction_kind varchar(40) NOT NULL,
  correlation_id uuid NOT NULL,
  model_configuration_id varchar(255) NOT NULL,
  assembly_request jsonb NOT NULL,
  manifest jsonb NOT NULL,
  manifest_hash varchar(64) NOT NULL,
  input_budget integer NOT NULL CHECK (input_budget > 0),
  actual_size integer NOT NULL CHECK (actual_size >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS context_bundles_situation_idx ON context_bundles(situation_id);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS context_bundles_revision_idx ON context_bundles(revision_id);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS context_bundles_correlation_unique ON context_bundles(correlation_id);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS context_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bundle_id uuid NOT NULL REFERENCES context_bundles(id) ON DELETE CASCADE,
  item_kind varchar(48) NOT NULL,
  subject_ref varchar(255) NOT NULL,
  source_ref text NOT NULL,
  status varchar(24) NOT NULL CHECK (status IN ('proposed', 'accepted', 'rejected', 'unknown', 'deferred', 'stale')),
  representation varchar(32) NOT NULL CHECK (representation IN ('exact', 'qualified_summary', 'recoverable_pointer', 'omitted')),
  content jsonb,
  content_hash varchar(64),
  inclusion_reason text NOT NULL,
  rebuild_condition text NOT NULL,
  sensitivity varchar(24) NOT NULL,
  position integer NOT NULL CHECK (position >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS context_items_bundle_position_unique ON context_items(bundle_id, position);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS context_items_bundle_idx ON context_items(bundle_id);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS context_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bundle_id uuid NOT NULL REFERENCES context_bundles(id) ON DELETE CASCADE,
  check_kind varchar(32) NOT NULL,
  passed boolean NOT NULL,
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS context_checks_bundle_idx ON context_checks(bundle_id);
