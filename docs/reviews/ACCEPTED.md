# Accepted limits and known deferred items

Project-wide limits that a review accepted, so Codex does not report them again as new (the review runner passes every `A-` row to Codex). Changed only by a governance change the owner approves. A finding that is real and accepted for one pull request only stays in that pull request's register.

Codex may still raise one of these with **new evidence** that the reason no longer holds; Claude then records a new finding that names the `A-` row.

**None yet.** The limits accepted in the repository this one was copied from (its `A-01` to `A-03`) do not carry over: everything in the copy counts as unreviewed, and an audit judges what stands. Its `A-01` (the Worker checks every picture of a map layer as a whole but does not decode compressed pixel data, `apps/api/src/map-layers.ts`) is judged again in section G.

| ID | Area | Limit | Why it is accepted | Source |
|---|---|---|---|---|
