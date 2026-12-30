-- Dec 22, 2026 (Matthew: "if somebody does something else that's not read as the actual workout for the day, we should ask them
-- what it was"): the member's own answer, kept beside what the watch or ring sent (type, name and sport stay as they came).
-- said: class, lift, run, bike, swim, cardio, yoga, sport, walk or other; NULL = never answered.
-- said_auto: 1 when Mileset filled it in from their answer to an earlier workout like it; NULL once they answer or confirm.
ALTER TABLE activities ADD COLUMN said TEXT;
ALTER TABLE activities ADD COLUMN said_auto INTEGER;
