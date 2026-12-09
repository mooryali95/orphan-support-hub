# Database performance and running-credit review

## Usage baseline

Recorded window: 25 November 2026 00:00 UTC to 8 December 2026 11:20:22 UTC. The final day is partial; records can lag activity. Figures are requested credits, not recorded deductions or cash paid.

| Resource                | Quantity             | Requested credits |
| ----------------------- | -------------------- | ----------------- |
| Pico compute            | 52.34 instance-hours | 4.052120932       |
| Worker days             | 75 worker-days       | 0.750000000       |
| Worker requests         | 1,012 requests       | 0.001518000       |
| Network egress          | 0.075825402 GB       | 0.034121481       |
| Build and plan activity | Unknown quantity     | 10.300000000      |

Returned running categories total 4.837760413 requested credits. Storage usage was not returned: this does not establish zero usage. Current Pico quote: 0.0774192 credits per active instance-hour.

## Database diagnostics

- Health snapshot: memory 62%, disk 13%, connections 11/60, pool clients 1/200, database 17.3 MB, WAL 64 MB, no recent exhaustion flag. Sustained load remains unmeasured.
- Query statistics reset: 28 November 2026 09:23:38 UTC. Cumulative elapsed query time is not CPU usage.
- Programs: 949 list calls, 501.51 ms total, 0.53 ms mean. Already cached for five minutes in programs.functions.ts; unchanged.
- Organisations: 4,209 list calls, 302.88 ms total, 0.07 ms mean. No previous request sharing.
- Existing indexes inspected. Plain EXPLAIN estimated tiny sequential scans and sorts: costs 1.04 organisations and 1.09 programs. Counts: 3 organisations, 7 programs, 39 offices. Extra indexes would have no supported current benefit; none added or removed.
- Largest public table/index allocations: orphans 147,456 bytes, sponsorships 122,880 bytes, programs 114,688 bytes. No storage cleanup justified.
- HTTP schedule interface returned no schedules. Reconcile, dispatch, health and retention handlers exist in source; external scheduling and execution history remain unverified.
- No public function body containing pg_notify or SQL NOTIFY found in the inspected search; no notification-commit contention measured.

## Implemented architecture decision

listPublicOrganizations and listOfficesMap share only overlapping anonymous requests through existing cachedPublic with zero TTL and no retained results. Later requests read current approval and office changes immediately. Publishable clients, RLS, selected columns and output contracts are unchanged. No authenticated or private child data enters the shared request store.

Sharing is per running server instance, not global. Sequential requests still query the database. A one-minute directory cache awaits the owner's freshness choice and is not implemented. Root AGENTS.md could not accept the note because its protected content exceeds the enforced size budget; this document records the decision instead.

## Verification

Eight focused tests passed: four existing cache tests and four directory tests. Controlled mocked workload: twenty overlapping calls issue one organisation query or one office RPC; subsequent calls read changed results, failures are not retained, and directory keys stay separate. This is simulated request reduction, not measured production savings or a 95% project-cost reduction.

Browser check: /organizations?lang=en returned HTTP 200, expected title and heading, rendered the directory and office map, with no page errors. Preview build log: build OK.

No migration, resource resizing, pause, deletion, retention change, financial-path change or scheduling change performed.

## Next measurements

1. Publish before measuring production directory calls per equivalent successful visit. Request sharing does not remove incoming app requests or worker-day charges.
2. Compare recorded Pico hours over representative matched-traffic windows in Settings → Plans & credit usage → Usage details after ingestion. Faster queries alone do not lower compute's hourly rate. Pico is already the smallest quoted size; no resize recommended.
3. Confirm external job inventory, actual executions and idle/wake behavior before scheduling changes. Automatic hibernation and visitor wake behavior were not verified. Manual pause makes database, auth and storage unavailable until explicitly resumed.

Realized credit savings and cash savings remain unknown. The implemented change reduces duplicate work without delaying updates.
