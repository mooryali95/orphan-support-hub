# Monitoring fixes

## Database cost and performance review

- [x] Measure project running credits, database health, busiest queries, indexes and scheduled jobs.
- [x] Reduce duplicate anonymous directory reads without changing freshness or access rules.
- [x] Verify query plans and request reduction; document savings limits and next measurements.

## Supporter questions assistant

- [x] Add a single-session AI Gateway assistant grounded only in public child cards and published sponsorship guidance.
- [x] Add privacy, authentication, input limits, cancellation and safe failure handling.
- [x] Verify five privacy tests, lint with no errors, preview build, and a signed-in streaming AI Gateway answer.
- [ ] Complete signed-in desktop/mobile UI checks: blocked by pending Vite module requests even after clearing the optimizer cache and restarting; the guest page renders but does not hydrate.

## Demo network

- [x] Add 34 country-distributed demo offices, including Albania.
- [x] Remove Saudi sample profiles from public display without deleting financial history.
- [x] Show explicit demo labels and future Rowad connection; verify map and directory.

- [x] Restore sponsor sponsorship lists without requesting protected child fields; show load errors separately from empty lists.
- [x] Count the entire email queue only for verified admins and reject failed counts.
- [x] Run four regression tests and check preview build output.
- [ ] Authenticated screen verification: blocked because the requesting user has no matching app account; requires signing in to the preview.

## Admin test accounts

- [x] Add admin-only creation, listing and safe deletion without exposing service credentials.
- [x] Add the tool to administration settings and verify security rules with tests.
- [ ] Click-through check in the preview: blocked because the temporary checking session cannot pass admin two-step verification; needs a signed-in admin.
