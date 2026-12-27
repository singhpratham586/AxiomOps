CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  domain TEXT NOT NULL CHECK(domain IN ('Retail','Manufacturing')),
  amount_limit INTEGER NOT NULL CHECK(amount_limit BETWEEN 0 AND 100000000),
  sequence INTEGER NOT NULL,
  next_event INTEGER
) STRICT;

CREATE TABLE connectors (
  tenant TEXT REFERENCES tenants(id),
  id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  online INTEGER NOT NULL DEFAULT 1 CHECK (online IN (0,1)),
  synced INTEGER NOT NULL,
  PRIMARY KEY(tenant, id)
) STRICT;

CREATE TABLE incidents (
  tenant TEXT REFERENCES tenants(id),
  id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK(severity IN ('Critical','High','Medium','Low')),
  assignee TEXT NOT NULL DEFAULT 'Unassigned',
  impact INTEGER NOT NULL CHECK(impact BETWEEN 0 AND 100000000),
  status TEXT NOT NULL DEFAULT 'Open'
    CHECK(status IN ('Open','Investigating','Awaiting approval','Resolved','Blocked','Rejected')),
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  resolved INTEGER,
  started INTEGER,
  run INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0,
  workflow TEXT,
  proposal TEXT,
  limitation TEXT,
  PRIMARY KEY(tenant,id)
) STRICT;
CREATE INDEX incident_status ON incidents(tenant,status,created DESC);

CREATE TABLE records (
  tenant TEXT,
  incident TEXT,
  id TEXT,
  connector TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  ref TEXT NOT NULL,
  fields TEXT NOT NULL CHECK(json_valid(fields)),
  PRIMARY KEY(tenant,incident,id),
  FOREIGN KEY(tenant,incident) REFERENCES incidents(tenant,id),
  FOREIGN KEY(tenant,connector) REFERENCES connectors(tenant,id)
) STRICT;
CREATE INDEX source_connector ON records(tenant,connector);

CREATE TABLE evidence (
  tenant TEXT,
  incident TEXT,
  run INTEGER,
  id TEXT,
  fields TEXT NOT NULL CHECK(json_valid(fields)),
  retrieved INTEGER NOT NULL,
  PRIMARY KEY(tenant,incident,run,id),
  FOREIGN KEY(tenant,incident,id) REFERENCES records(tenant,incident,id)
) STRICT;

CREATE TABLE executions (
  tenant TEXT,
  incident TEXT,
  run INTEGER NOT NULL,
  approved_by TEXT NOT NULL,
  executed INTEGER NOT NULL,
  proposal TEXT NOT NULL CHECK(json_valid(proposal)),
  outcome TEXT NOT NULL CHECK(json_valid(outcome)),
  PRIMARY KEY(tenant,incident),
  FOREIGN KEY(tenant,incident) REFERENCES incidents(tenant,id)
) STRICT;

CREATE TABLE audit (
  id INTEGER PRIMARY KEY,
  tenant TEXT NOT NULL REFERENCES tenants(id),
  incident TEXT,
  run INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  at INTEGER NOT NULL,
  FOREIGN KEY(tenant,incident) REFERENCES incidents(tenant,id)
) STRICT;
CREATE INDEX audit_latest ON audit(tenant,at DESC,id DESC);
CREATE INDEX audit_timeline ON audit(tenant,incident,at);

CREATE TABLE workflows (
  tenant TEXT REFERENCES tenants(id),
  id TEXT,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  steps TEXT NOT NULL CHECK(json_valid(steps)),
  published INTEGER NOT NULL CHECK(published IN (0,1)),
  PRIMARY KEY(tenant,id,version)
) STRICT;

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  expires INTEGER NOT NULL
) STRICT;
PRAGMA user_version = 1;
