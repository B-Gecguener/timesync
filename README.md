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
Unauthenticated visitors can still tap any calendar day to inspect its vote breakdown (inspectedDate) without logging in.
Interactive Calendar with Tap & Drag Multi-Select:
Monday-to-Sunday monthly grid (Mo–So) with month navigation and a "Heute" shortcut.
Pointer/touch handlers (onPointerDown, onPointerMove, onPointerUp) allow tapping single days or dragging across date ranges (getDateRange) to select multiple dates at once.
3-Tier Batch Availability Voting:
Selecting dates opens a sticky bottom action bar to apply a status across the entire selection (or clear votes via the trash icon):
preferred ("Bevorzugt" — Sage/Mint green)
maybe ("Nicht bevorzugt" — Candlelight amber)
unavailable ("Nicht kann" — Dusty rose)
Votes are stored in space.votes using the key format ${dateIso}_${participantId}.
Live Match Ranking (useMemo):
Aggregates all voted dates and separates them into 100 % Match · Alle können! (zero unavailable votes and all participants accounted for) and Beste Tage / Weitere Tage.
Sorted by: highest total available count (preferred + maybe), most preferred votes, fewest unavailable votes, and chronological order.
Clicking any ResultCard jumps the calendar directly to that date's month.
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
Creating a new space inserts a row into spaces and updates the browser URL via window.history.pushState to ?space=<slug>.
Opening any URL with ?space=<slug> fetches that space, its participants, and its votes directly from Supabase.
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

-- 3. Calendar votes (one vote per person per date)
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
votes DB rows → UI state map: Rows { date_iso, participant_id, status } are flattened into space.votes using the key ${date_iso}_${participant_id}.   
README.md
Unique constraint conflict handling: Batch calendar updates use .upsert(rows, { onConflict: 'space_id,participant_id,date_iso' }) so tapping or dragging across previously voted dates cleanly overwrites existing statuses.
3. Role Grants, Security (RLS) & Maintenance
After creating the tables above, run supabase/secure-access.sql in the SQL Editor. It
- enables Row Level Security and revokes all direct table access from anon and authenticated,
- exposes four functions instead: get_space, create_space, join_space, set_votes,
- checks the group PIN on the server (join and vote) and never sends it to the browser,
- blocks PIN attempts for a space after 20 wrong tries within 15 minutes.

Anyone who has a space's link can still view it. Anyone who has the link (and PIN, if set) can vote under any name, since there are no accounts.
Limits
Run supabase/add-limits.sql: title 100, note 300 and name 40 characters; 40 people per space; 750 voted days per person, at most 5 years ahead; 30 new spaces per hour and 2000 in total (across all users).

Automatic Cleanup (pg_cron)
Enable pg_cron (CREATE EXTENSION IF NOT EXISTS pg_cron;), then run supabase/keep-active-spaces.sql. A nightly job (03:00 UTC) deletes a space (cascading to participants and votes) only if nothing happened for 90 days AND none of its voted dates is today or later. Activity means a new participant or a vote being set, changed or removed; it is stored in spaces.last_activity_at by triggers. Just opening a space does not count.

4. Realtime Sync & Write Flow
Channel (App.jsx): space-live-${space.id} uses Realtime Broadcast. After a successful join or vote, the client sends an empty "changed" message and other clients reload via get_space in the background. No publication setup is needed; "Allow public access" must be enabled in the Realtime settings.
Optimistic UI Updates: handleApplyBatchVote updates local state immediately, runs writes one after another, and rolls the change back if saving fails.
