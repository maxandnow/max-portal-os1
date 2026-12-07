CREATE TABLE IF NOT EXISTS _rollback_guard (ok INTEGER NOT NULL CHECK(ok=1));
DELETE FROM _rollback_guard;
INSERT INTO _rollback_guard SELECT CASE WHEN (SELECT COUNT(*) FROM sports_odds_observations)=0 AND (SELECT COUNT(*) FROM sports_odds_runs)=0 THEN 1 ELSE 0 END;
DROP TABLE _rollback_guard;
DROP TABLE sports_odds_observations;
DROP TABLE sports_odds_runs;
DELETE FROM d1_migrations WHERE name='0043_sports_odds_provider.sql';
