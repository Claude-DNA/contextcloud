export const walletSchema = `
CREATE TABLE IF NOT EXISTS ct_wallet(
 uid text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 period text NOT NULL DEFAULT '', included integer NOT NULL DEFAULT 0 CHECK(included>=0),
 extra integer NOT NULL DEFAULT 0 CHECK(extra>=0), prefs jsonb NOT NULL DEFAULT '{}',
 customer text UNIQUE, subscription text, plan text NOT NULL DEFAULT 'free',
 paid_until timestamptz, frozen boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS ct_ledger(
 id bigserial PRIMARY KEY, uid text NOT NULL REFERENCES ct_wallet(uid) ON DELETE CASCADE,
 ref text UNIQUE NOT NULL, label text NOT NULL, amount integer NOT NULL,
 created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ct_history ON ct_ledger(uid,id DESC);
CREATE TABLE IF NOT EXISTS ct_holds(
 ref text PRIMARY KEY, uid text NOT NULL REFERENCES ct_wallet(uid) ON DELETE CASCADE,
 period text NOT NULL, allowance int NOT NULL, extra int NOT NULL, service text NOT NULL,
 created timestamptz NOT NULL DEFAULT now()
);
`;
