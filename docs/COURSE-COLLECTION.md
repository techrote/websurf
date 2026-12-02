# Keeping and sharing a surf course

Open **Course collection** from the game or **Browse collection** in the Workshop. The collection combines the authored catalog with your own saved courses. Its small isometric previews are generated from course geometry; they do not require WebGL.

## Keep a line

Use **Keep a copy** on an authored course, **Save to collection** in the Workshop, or **Keep this course** in the game's options. A saved course is a complete normal course document. Saving identical content again does not create a duplicate. Editing a copy changes its content identity, so its clean times stay separate from the original course.

Favorites, search and category filters help find courses. Choose **66 Hz** or **100 Hz** to see compatible PBs and launch that rate. A PB is shown only for the exact course content, current physics version, effective settings and browser identity. A missing PB is not a statement about records from another version or browser. LAB courses are marked assisted.

**Edit** opens the selected course in the Workshop draft. **Ride** opens a saved course without replacing that draft. Removing a saved course offers **Undo remove** while this page remains open; it leaves PB storage unchanged.

## Exchange files or links

**Share** creates a self-contained course URL. Its payload lives in the URL fragment and is decoded locally. Small courses use browser-native gzip when available; an uncompressed format remains supported. Links are limited to 24,000 payload characters. Larger courses use **Download JSON** instead.

Opening a shared link loads that course for play. It does not save the map or replace the recipient's Workshop draft. The recipient can explicitly keep it or edit it. A malformed link displays an explanation and loads Training Ridge.

Import one course, multiple course JSON files, or an exported collection. Drag and drop works on the collection page. Every document is validated before the write transaction begins. Invalid files and collection-budget failures leave the existing collection unchanged. Exporting the collection packages complete editable documents, without PBs, browser settings or accounts.

## Storage and limits

The collection uses IndexedDB on the current browser origin. Its bounded budget is 64 courses and 12 MB of canonical UTF-8 course data; each course is limited to 750 KB. Byte limits count encoded bytes, including non-ASCII text. IndexedDB transactions resolve only after their complete event. A failed batch is aborted atomically, and writes from multiple tabs share the same store transaction boundary.

Browser storage can be cleared, blocked, evicted or made unavailable. It is not a backup service. If the collection cannot open, the collection page explicitly switches to a session-only collection and recommends JSON export. It does not silently change persistence after a failed save. Keep valuable authored courses in exported files as well.

The application does not request persistent-storage permission automatically or create a service worker. Runtime assets remain local and versioned with the static release. There is no backend, account, cloud upload or network leaderboard.

## Qualification

Node tests cover canonical deduplication, independent returned values, invalid imports, concurrent collection budgets, UTF-8 byte limits, exact plain/gzip link roundtrips and bounded decompression. The real Chromium persistence/UI gate additionally exercises two IndexedDB connections, close/reopen, collection actions, files, literal imported names, compact layout, and loading saved/shared courses through the actual game loader with a renderer stub. It explicitly does not claim WebGL or physical mouse acceptance.

`collection-browser.test.mjs` can also run under `WEBSURF_COLLECTION_BROWSER=firefox`; the numerical CI lane runs that non-WebGL gate. Evidence is written per browser in `docs/evidence/course-collection/`, with exact scope recorded in each report.
