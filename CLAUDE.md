# Working on Premium Planner

- **Pull requests and merging:** when a piece of work the user asked for is finished and its tests pass
  (lint, `npm test`, and the browser checks: `npm run build && npm run test:e2e:parts`), open a pull request
  to `main` and merge it without asking. Don't merge if a check fails; say what failed. After merging, check
  that the "Test and publish" run on `main` succeeds, then tell the user it's live. (Asked for on Dec 24, 2026.)
- `PROJECT.md` holds the decisions, the steps so far and what is still to do.
