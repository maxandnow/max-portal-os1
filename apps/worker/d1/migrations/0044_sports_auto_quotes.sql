-- Records the provider quote used for a new experimental prediction.
CREATE TABLE sports_auto_quote_links (
  prediction_id TEXT PRIMARY KEY REFERENCES sports_auto_predictions(id),
  provider_event_id TEXT NOT NULL,
  bookmaker TEXT NOT NULL,
  line REAL NOT NULL,
  price INTEGER NOT NULL,
  market_updated_at TEXT NOT NULL,
  observed_at TEXT NOT NULL
);
CREATE TRIGGER sports_auto_quote_no_update BEFORE UPDATE ON sports_auto_quote_links BEGIN SELECT RAISE(ABORT, 'Prediction quotes are append-only'); END;
CREATE TRIGGER sports_auto_quote_no_delete BEFORE DELETE ON sports_auto_quote_links BEGIN SELECT RAISE(ABORT, 'Prediction quotes are append-only'); END;
