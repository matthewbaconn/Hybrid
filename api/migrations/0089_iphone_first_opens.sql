-- Jan 1, 2027 (Boss: "i just want to know when someone downloads an app"): how many iPhones opened the app for the first time each day, and how
-- many of those phones then made an account or logged in to one. Numbers per day only: no person, phone, address or code. Apple's day (California time).
CREATE TABLE IF NOT EXISTS iphone_first_opens (day TEXT PRIMARY KEY, opens INTEGER NOT NULL DEFAULT 0, signups INTEGER NOT NULL DEFAULT 0, logins INTEGER NOT NULL DEFAULT 0);
