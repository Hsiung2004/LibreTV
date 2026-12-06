# LibreTV Pages Edition V1.1 — search and favorites

This branch builds on the existing Cloudflare Pages installation. It does not upgrade to the upstream Next.js architecture or merge backup-2025. Existing proxy, binary image handling, recommendation paging, version check, and passwords are retained.

## Search
- Default: normalize Unicode, case, punctuation and simplified/traditional Chinese characters with a locally bundled OpenCC first-candidate dictionary.
- Query original and simplified forms, at most eight pages per query/source. Exact matches first, then full-title substring matches; optional fuzzy mode is conservative. Only filters the results actually returned by configured sources.
- Merge sources for identical normalized title, known year and recognized type. Unknown year/type is kept separate; remakes remain separate.
- Choose year, type, relevance/title/year sort and individual source. Existing content filtering is retained.
- Home recommendations and search results are distinct; a home favorite may lack year or source metadata. In that case viewing it searches the title again, rather than assuming an ambiguous identity.

## Favorites
- Home, search results and player support adding/removing favorites.
- LocalStorage, up to 1,000 entries, per browser and origin; export/import JSON with merging and deduplication by saved key.
- Continue from existing viewing history when matching source/video ID and a same-origin player URL are available.
- No D1 binding or new account system yet. The existing site password uses a client-side hash check; it is not adequate server-side authorization for private cloud records. Do not connect a shared writable database to that mechanism.

## Verification before merging
1. Configure an explicitly allowed Cloudflare Pages preview branch, preferably protect it with Cloudflare Access. Preview variables are separate from Production. Do not expose existing secrets.
2. Open preview URL; test exact and Traditional/Simplified title search, filter modes, source selection, no-result behavior, and different-year remakes.
3. Add favorites from recommendations/results/player, refresh, remove, import/export, and test playback continuation; test desktop and mobile.
4. Check 48-item recommendations, cover images, version check, and password behavior.
5. Merge only after preview validation. Production remains on main, and existing domain and settings stay unchanged. If regression occurs, restore a prior successful deployment and revert the Git commit.

Automated checks performed during development: JavaScript syntax for changed scripts; representative relevance/grouping/Chinese normalization fixtures; mock-DOM favorite add/remove/list and LocalStorage persistence. Actual Cloudflare deployment and third-party source availability have not been verified.
