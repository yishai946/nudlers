-- Related transactions: an expense and the transfers that paid it back
-- (e.g. you paid for dinner and friends sent their share), or any other set
-- of transactions the user wants to remember belong together.
--
-- A transaction belongs to at most one group. Rows follow their transaction:
-- deleting a transaction removes it from its group, and a group left with
-- fewer than two members is removed by the trigger below, however the member
-- was removed (unlink, transaction delete, delete-all).

CREATE TABLE IF NOT EXISTS transaction_link_groups (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transaction_links (
  group_id INTEGER NOT NULL REFERENCES transaction_link_groups(id) ON DELETE CASCADE,
  identifier VARCHAR(50) NOT NULL,
  vendor VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (identifier, vendor),
  FOREIGN KEY (identifier, vendor) REFERENCES transactions(identifier, vendor) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_transaction_links_group ON transaction_links(group_id);

-- A group with one member links nothing: drop it (its last link row goes with it
-- through ON DELETE CASCADE). Row-level AFTER triggers run at the end of the
-- statement, so a multi-row delete sees the final member count.
CREATE OR REPLACE FUNCTION prune_transaction_link_group() RETURNS trigger AS $$
BEGIN
  DELETE FROM transaction_link_groups g
  WHERE g.id = OLD.group_id
    AND (SELECT COUNT(*) FROM transaction_links l WHERE l.group_id = g.id) < 2;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prune_transaction_link_group ON transaction_links;
CREATE TRIGGER trg_prune_transaction_link_group
  AFTER DELETE ON transaction_links
  FOR EACH ROW EXECUTE FUNCTION prune_transaction_link_group();
