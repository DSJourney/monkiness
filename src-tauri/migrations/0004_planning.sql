-- Plans are independent of events. Completing one does not change application status.
ALTER TABLE applications ADD COLUMN next_action TEXT;
ALTER TABLE applications ADD COLUMN due_on TEXT;
ALTER TABLE applications ADD COLUMN questions_to_ask TEXT;

-- Only the most recent comparison is kept. Preferences themselves live in settings.
ALTER TABLE applications ADD COLUMN preference_check TEXT;
