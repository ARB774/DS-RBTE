ALTER TABLE users ADD COLUMN IF NOT EXISTS portal_id varchar(32);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS users_portal_id_unique ON users(portal_id);--> statement-breakpoint
DELETE FROM sessions;
