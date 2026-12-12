# Storage cleanup checkpoint

The workspace snapshot budget is separate from the sandbox's free disk space.
After the deeper cleanup, the estimated persistable workspace is about 91 MiB,
with approximately 37 MiB headroom against the documented ~128 MiB cap.

Kept: current 60-moment and story standalone previews, approved laugh, all 126
public audio files (120 takes plus comparison references), source code, story
manuscript, model/runtime assets, original design assets, uploads, and Git history.

Removed historical generated root screenshots. The older review gallery's twelve
embedded PNG copies were replaced by references to byte-identical original files
already in its adjacent `shots/` folder; open the report with that folder present.
The report is no longer a self-contained image package.

The legacy six-scene page now reuses the current native-speed audio assets rather
than storing another ~9 MiB embedded WAV pack. Its tests and labels were updated.
The old generator defaults to the shared assets; recreating the obsolete WAV pack
requires the explicit `--regenerate-legacy-wav` flag.

Git objects were repacked with pruning disabled. HEAD and all refs were checked
unchanged; no commit history was rewritten. Source files were not committed or
pushed. Frontend build and 30 regression tests passed; the running preview returned
HTTP 200. Browser binaries removed in the previous cache cleanup were not downloaded
again merely to validate file deletion.

Earlier superseded standalone voice audition exports and six-scene HTML had already
been removed. Their builder sources remain available. Do not automatically recreate
large historical exports or inline audio copies during normal work.
