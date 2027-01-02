INSERT INTO settings(key,value) VALUES('national_id_capture_required','1') ON CONFLICT(key) DO NOTHING;
