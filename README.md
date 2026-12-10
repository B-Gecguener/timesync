1. Concept & Purpose
TimeSync is a mobile-first, German-language group scheduling web app designed for quick coordination among friends without requiring user accounts. Instead of voting on pre-defined time slots, participants freely mark their availability directly on an interactive monthly calendar, and the app calculates the best matching dates in real time.   
App.jsx
2. Tech Stack & Persistence
Framework: React (Vite) with hooks (useState, useMemo, useEffect, useRef)   
App.jsx
+ 1
Styling & Icons: Tailwind CSS v4 (@import "tailwindcss") and lucide-react   
App.jsx
+ 1
Typography: self-hosted fonts (@fontsource, imported in main.jsx) — Silkscreen / VT323 (.font-pixel, .font-vt) for headings, logos, badges, and buttons; JetBrains Mono / Space Mono (.font-mono-lofi) for dates, forms, and participant details   
App.jsx
+ 1
Data Persistence (Current): Client-side localStorage:
tf_calendar_spaces_v1: Stores all created spaces, participants, and vote maps.
tf_user_<slug>: Remembers the active participant per space.

App.jsx
Backend Readiness: Inline comments (// Hier: await supabase.from(...)) mark the exact integration points for connecting a Supabase/PostgreSQL backend later.   
App.jsx
3. Core Features & Logic
Open-Calendar Spaces (view === 'create'):
Users create a space with a Group Title, optional Description, Start Month (YYYY-MM), and optional numeric Group PIN (up to 6 digits).
Automatically generates a URL-safe slug (converting German umlauts ä, ö, ü, ß) and shares spaces via the ?space=<slug> query parameter.
Frictionless Guest Join:
Visitors enter their first name (and PIN if protected) to join. Entering an existing participant's name restores their session across devices.
Unauthenticated visitors can still tap any calendar day to see, hour by hour, how the group voted (read-only) without logging in.
Votes in 1-hour steps (08:00–24:00, constants/hours.js):
Every space works with hours; there is no setting for it. Hour 18 means 18:00–19:00.
Month view (CalendarGrid.jsx): Monday-to-Sunday grid (Mo–So) with month navigation and a "Heute" shortcut. Tapping a day opens its hour list. A long press and drag (mouse: drag) selects several days, which then get the same hours at once: "Ganzer Tag" (8–24), "Tagsüber" (8–18) or "Abends" (18–24). Each day is coloured by your strongest vote that day (Bevorzugt before Notfalls before Kann nicht); small dots show how the others voted. The exact hours are in the day view.
Day view (DayHours.jsx): tap or drag hours, or use the same three quick buttons, then pick a status. Each row also shows how the group voted for that hour. Below the list is the best time slot of that day.
Tap / drag selection for both views lives in hooks/useDragSelection.js.
3-Tier Availability Voting:
A sticky bottom action bar applies a status to the selection (or clears it via the trash icon):
preferred ("Bevorzugt" — Sage/Mint green)
maybe ("Notfalls" — Candlelight amber)
unavailable ("Kann nicht" — Dusty rose)
Votes are stored in space.votes using the key format ${dateIso}_${hour}_${participantId}.
Live Ranking of time slots (utils/availability.js):
For each upcoming day the app finds the best slot: the people who said "Bevorzugt" or "Notfalls" for every hour in it. Most people wins, then the longest slot, then the most "Bevorzugt", then the earliest start. Slots where everyone who voted can come are listed under 100 % Match · Alle können!, the rest under Beste Zeitfenster / Weitere Zeitfenster, sorted the same way across days.
Above the list, "Mind. 1/2/3/4 Std." hides shorter slots, and "Nur meine" shows only slots in which you can for the whole time.
Clicking any ResultCard opens that day with the slot highlighted.
Native Sharing: Uses the Web Share API (navigator.share) on mobile devices with automatic clipboard copy fallback.

App.jsx
4. Visual Design ("lofi.cafe" Aesthetic)
Full-Viewport Twilight Scene & CRT Overlay:
Fixed ambient background (fixed inset-0 -z-10) featuring a radial desk-lamp glow and an illustrated SVG twilight window (crescent moon/dusk orb, pixel stars, rooftop silhouettes, animated rain streaks, potted plant, and steaming coffee mug).
Non-interactive ~3% opacity CRT scanline and vignette overlay (z-50 pointer-events-none).
Dual Ambient Mood Toggle:
Header mood switch (CloudRain / Sunset icon) toggles between Rainy Night (#12111C to #1E1B2E deep indigo/plum) and Warm Sunset Desk (#1F171A to #2D1D24 warm dusk).
Color System & Tactile Components:
Frosted dark-glass cards (bg-[#171624]/75 backdrop-blur-md), 1px warm amber borders (border-amber-200/15), and crisp retro corners (rounded-lg).
Warm cream primary text (#EDE8DF), muted lavender-gray secondary text (#9E98B3), recessed terminal-style inputs (bg-[#0D0C14]/80), tactile mechanical vote buttons with inner bevel shadows, segmented retro level-meter progress bars, and a "☕ late-night scheduling · synced locally" status badge.

1. Backend Architecture & Client Setup
TimeSync uses Supabase (PostgreSQL) with Supabase Realtime for persistent, cross-device group scheduling without user accounts.   
README.md
Client Package: @supabase/supabase-js initialized in src/supabaseClient.js.
Environment Variables (.env.local in project root):
VITE_SUPABASE_URL — Project API URL (https://<project-id>.supabase.co, without trailing slashes or subpaths).
VITE_SUPABASE_ANON_KEY — Public anon key exposed to the Vite frontend.
Routing & Fallback Behavior:
Opening the root URL without parameters shows the "Neuen Space erstellen" form.
README.md
Creating a new space calls the create_space function and updates the browser URL via window.history.pushState to ?space=<slug>.
Opening any URL with ?space=<slug> loads that space, its participants, and its votes through the get_space function.
Hybrid Session Persistence:
Cloud data (spaces, participants, votes) lives in Supabase PostgreSQL.
Active guest identity per space remains cached locally in localStorage under tf_user_<slug> so returning visitors stay logged in on their device.   
README.md
2. PostgreSQL Schema (public schema)
Three relational tables store all group data, using ON DELETE CASCADE so removing a space automatically cleans up its participants and votes:
-- 1. Spaces (Friend groups)
CREATE TABLE spaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  pin TEXT DEFAULT '',
  start_month TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Participants per space
CREATE TABLE participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID REFERENCES spaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(space_id, name)
);

-- 3. Calendar votes (one vote per person per date; supabase/add-hours.sql adds an hour column)
CREATE TABLE votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id UUID REFERENCES spaces(id) ON DELETE CASCADE NOT NULL,
  participant_id UUID REFERENCES participants(id) ON DELETE CASCADE NOT NULL,
  date_iso TEXT NOT NULL,
  status TEXT CHECK (status IN ('preferred', 'maybe', 'unavailable')) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(space_id, participant_id, date_iso)
);

-- Lookup indexes
CREATE INDEX idx_spaces_slug ON spaces(slug);
CREATE INDEX idx_participants_space ON participants(space_id);
CREATE INDEX idx_votes_space ON votes(space_id);

Data Mapping in App.jsx
votes DB rows → UI state map: get_space returns one entry per person and day, { date_iso, participant_id, hours: { "18": "p", ... } } (p/m/u = preferred/maybe/unavailable). The app flattens it into space.votes using the key ${date_iso}_${hour}_${participant_id}.   
README.md
Batch vote updates: the client sends the selected dates and hours in one set_votes call (p_dates × p_hours; status null removes the votes) and overwrites existing votes for those hours.
3. Role Grants, Security (RLS) & Maintenance
After creating the tables above, run supabase/secure-access.sql in the SQL Editor. It
- enables Row Level Security and revokes all direct table access from anon and authenticated,
- exposes four functions instead: get_space, create_space, join_space, set_votes,
- checks the group PIN on the server (join and vote) and never sends it to the browser,
- blocks PIN attempts for a space after 20 wrong tries within 15 minutes.

Anyone who has a space's link can still view it. Anyone who has the link (and PIN, if set) can vote under any name, since there are no accounts.
Limits
Run supabase/add-hours.sql after the other scripts, then deploy the new app right away. It adds votes.hour (0–23, unique per person, date and hour), turns every existing day vote into the hours 8–23 with the same status, and replaces get_space and set_votes. The 750-day limit per person is now checked once per set_votes call (distinct days), not per row.

Run supabase/add-limits.sql: title 100, note 300 and name 40 characters; 40 people per space; 750 voted days per person, at most 5 years ahead; 30 new spaces per hour and 2000 in total (across all users).

Automatic Cleanup (pg_cron)
Enable pg_cron (CREATE EXTENSION IF NOT EXISTS pg_cron;), then run supabase/keep-active-spaces.sql. A nightly job (03:00 UTC) deletes a space (cascading to participants and votes) only if nothing happened for 90 days AND none of its voted dates is today or later. Activity means a new participant or a vote being set, changed or removed; it is stored in spaces.last_activity_at by triggers. Just opening a space does not count.

4. Realtime Sync & Write Flow
Channel (App.jsx): space-live-${space.id} uses Realtime Broadcast. After a successful join or vote, the client sends an empty "changed" message and other clients reload via get_space in the background. No publication setup is needed; "Allow public access" must be enabled in the Realtime settings.
Optimistic UI Updates: handleApplyBatchVote updates local state immediately, runs writes one after another, and rolls the change back if saving fails.
