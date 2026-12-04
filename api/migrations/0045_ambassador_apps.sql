-- Ambassador applications from the public website (Dec 3, 2026). Read by the owner only (/api/admin/applications).
CREATE TABLE IF NOT EXISTS ambassador_apps (
  id TEXT PRIMARY KEY, name TEXT, email TEXT, instagram TEXT, sport TEXT, about TEXT, src TEXT, created TEXT, status TEXT DEFAULT 'new'
);
CREATE INDEX IF NOT EXISTS ambassador_apps_created ON ambassador_apps (created);
