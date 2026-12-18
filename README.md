# Dove public website — review candidate

Standalone static website only. Publish directory: `site`. No build command. No application code, OAuth secrets, databases or deployment workflows included.

This is a REVIEW candidate, not an effective final legal notice and not ready for Google verification submission. The source retains noindex/draft notices. Actual AI gateway downstream terms, Workspace-data handling, retention/backups and final policy facts need confirmation before a final policy release. Publishing a review does not complete Google verification.

Source: public-site/site at local Dove review commit1bab0b9, with audit notes at e756efb. Exact approved logo embedded in pages. Intended isolated hosting only; must not replace existing Dove application.

Security: _headers is host-dependent and must be tested. No scripts/forms/trackers. Existing internal navigation uses /privacy/ and /terms/; use a root-domain static site, not a repository-subpath host without adjustments. Unknown routes should404, not a SPA fallback.
