BingeDiary — Phase 2.1: International Discovery

UPGRADE
1. Back up your current Phase 2 project folder.
2. Replace index.html, style.css and app.js together in the original folder.
3. Run index.html through VS Code Live Server; press Ctrl+F5 in the browser.
4. Keep the exact same browser and origin (scheme, hostname and port) to retain
   your existing watchlist. The localStorage key is unchanged.
No extra packages, frameworks, backend, API keys or accounts are required.

WHAT IS NEW
- Discovery category chips: All shows, K-Drama, C-Drama, J-Drama, Anime,
  Thai Drama, Malay Shows, English, Spanish, Turkish, Hindi, Indonesian, French.
- The language dropdown includes supported international collection languages
  even before they appear in the loaded TVmaze catalogue.
- Discover starts with the first TVmaze index page and gradually adds one
  curated title per international collection. Selecting a language/category
  requests the remaining titles in that collection and caches successful queries
  for the current session. Only search terms and expected release years are
  curated; show metadata, images, ratings and details are fetched from TVmaze.
- Japanese language includes Japanese shows generally; J-Drama selects scripted
  Japanese shows and Anime selects Japanese animation.
- TVmaze IDs deduplicate titles; requests are spaced to respect rate limits,
  time out after 15 seconds and retry once on HTTP 429. Failed collection
  requests can be retried. Some titles may not match available API records.
- Filters and sorting operate on loaded records; the featured title reflects
  the selected filters. Global search still queries the wider TVmaze catalogue.
  Load more catalogue shows fetches the next index page, not a language-specific
  page. The collections are curated samples, not an exhaustive global catalogue.

TESTING CHECKLIST
1. Open Discover; confirm the language dropdown and category buttons appear.
2. Select Korean; wait for the collection-loading message to finish. Check
   that results are Korean and the selection does not reset.
3. Select C-Drama, Malay Shows and Thai Drama. Confirm matching languages.
4. Switch between J-Drama and Anime. Confirm they show the appropriate types.
5. Search for a show outside the collections. Global search should still work.
6. Test genre and rating filters, sorting, clear filters and load more.
7. Open a show's details, add it to your watchlist, set status to Watching,
   refresh and confirm the saved show and status persist; remove a test show.
8. Check the Console (Ctrl+Shift+J) for unexpected errors. If a collection
   request fails, use Retry collection or search by title.

Validation: JavaScript syntax checked with Node; Chromium DOM interaction tests
passed with simulated API responses and simulated browser storage (including
storage rehydration). Live API requests and actual browser storage across
navigation could not be tested in the development environment. Verify locally.

TVmaze documentation: https://www.tvmaze.com/api
TVmaze data is licensed CC BY-SA. BingeDiary does not stream video.

PHASE 3 — PERSONAL BINGE DIARY (v3.0)
Upgrade: back up your existing project, then replace index.html, style.css,
and app.js. Keep the same browser and Live Server origin (host and port)
to retain your existing watchlist. The localStorage key is unchanged.

1. Save a show and open My Watchlist. Choose + Write diary (or Edit diary).
2. Select watching status and optional personal rating (1–10).
3. Enter episodes watched. Total episodes can be left blank or entered manually.
   Look up episodes uses GET /shows/{id}/episodes; Use listed count copies the
   number of regular episodes returned by TVmaze. The count can include upcoming
   episodes and is not necessarily the final total. It is not automatically
   refreshed or imposed on your entry. Specials are excluded by the endpoint.
4. Enter optional start/completion dates, review and notes. Save diary entry.
5. My Diary displays saved entries; search by title/review/notes and sort by
   recently updated, personal rating or title. Edit or delete an entry here.
6. Deleting a diary entry preserves the watchlist show. Removing a show with
   an entry deletes both, after confirmation. Cancelling the editor discards
   unsaved changes. Status and progress are independently controlled.
7. Refresh and confirm that ratings, notes, episode progress and status persist.
   All data is browser-local; it is not synced to other devices.

Architecture: diary fields are nested in each saved show within state.favorites.
The centralized render() function updates watchlist, diary, and counters;
JSON.stringify/JSON.parse persist the records under the existing key.
Episode lookups use the existing async getJSON() helper with HTTP checks,
request spacing and timeout, and cache counts in memory for this session.

Tests: node --check and mocked API Chromium checks for Phase 2.1 regression,
watchlist status/storage rehydration, diary creation, edit/cancel, episode lookup,
invalid counts and dates, diary searching and deletion. Real TVmaze data and
browser persistence on your own Live Server origin still need local verification.


PHASE 4 — STATISTICS, RECOMMENDATIONS & UI (v4.0)
Replace index.html, style.css, app.js after backing up Phase 3. No packages or
additional API keys. Same watchlist key and record shape; use the same origin.
My Statistics derives counts from the current watchlist and diary. Episodes
are summed from diary entries only. Estimated time is recorded episode count
multiplied by known average/listed runtime; coverage is displayed and records
without runtime are excluded. Averages use only personal ratings. Genre counts
refer to shows started or watched (including status), not episodes, and each
show can have multiple genres. Language counts cover saved shows. Empty data
shows a helpful message or dash. Rankings use personal ratings, not TVmaze.
Surprise Me randomly chooses an unsaved show from loaded records (including
international selections); it is not a catalogue-wide recommendation or AI.
A second click avoids the last result when alternatives exist. It can be saved
or opened in the existing detail dialog. Light/dark preference is stored under
bingediary_theme_v1 separately. Charts use native HTML/CSS, no dependencies.

Phase 4 checks: mocked Chromium regression tests and analytics totals, empty
states, recommendation selection/details, theme restoration, mobile overflow
and desktop/mobile visual inspection passed. Live API and real browser
storage on your local origin still require verification.


PHASE 4.1 — AFTERGLOW VISUAL UPDATE
New charcoal, rose and amber palette with warm light mode, gradient hero and buttons, custom favicon, accessible focus, responsive hover and dialog transitions, and reduced-motion support. Existing storage keys and API logic are unchanged. Replace index.html, style.css, app.js and add favicon.svg.
