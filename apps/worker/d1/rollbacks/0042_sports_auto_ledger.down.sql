CREATE TABLE IF NOT EXISTS _rollback_guard (ok INTEGER NOT NULL CHECK(ok=1));
DELETE FROM _rollback_guard;
INSERT INTO _rollback_guard SELECT CASE WHEN (SELECT COUNT(*) FROM sports_auto_predictions)=0 AND (SELECT COUNT(*) FROM sports_auto_observations)=0 THEN 1 ELSE 0 END;
DROP TABLE _rollback_guard;
DROP TABLE sports_auto_observations;
DROP TABLE sports_auto_predictions;
DROP TABLE sports_auto_status;
DELETE FROM d1_migrations WHERE name='0042_sports_auto_ledger.sql';
