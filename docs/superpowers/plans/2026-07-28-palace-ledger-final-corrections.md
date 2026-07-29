# Palace Ledger Final Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the three residual final-review findings without changing gameplay, permanent idempotency, rewards, responsive layout, or deployment state.

**Architecture:** Validate daily completion dates at the `applyChallengeOutcome` write boundary before any seal, completion key, reward, or milestone mutation. Reuse the already-isolated snapshot returned by `save()` so `commit()` does not clone permanent history a second time. Change the production store resource URL so returning browsers cannot reuse the pre-fix script.

**Tech Stack:** Static HTML/CSS, browser JavaScript modules, the existing `tests/regressions.html` browser harness, Git.

## Global Constraints

- Preserve unbounded `completedKeys`; lifetime replay protection remains exact.
- Preserve all existing game modes, stories, items, easter eggs, scores, audio patterns, reward ordering, Canvas-only glow, and responsive behavior.
- Add no dependency, server, network API, analytics, or external asset.
- Do not merge, push, publish, or modify `origin/main`.
- Use strict RED → GREEN for behavior and performance changes.

---

### Task 1: Reject Invalid Daily Completion Dates Before Mutation

**Files:**
- Modify: `tests/regressions.js`
- Modify: `src/military-ledger-store.js`

**Interfaces:**
- Consumes: `TetrisMilitaryLedgerStore.applyChallengeOutcome(state, input)` and `createLedgerStore(storage).commit(input)`.
- Produces: a daily completion is accepted only when its effective date is a valid Gregorian `YYYY-MM-DD` value consistent with a valid daily record.

- [ ] **Step 1: Write the failing commit-path regression**

Add a real store test using two valid seals and a daily completion whose explicit and daily dates are `2026-02-29`. Assert literal outcomes:

```js
var invalidDateState = Ledger.createInitialLedger();
invalidDateState.seals.dates = ['2026-02-27', '2026-02-28'];
invalidDateState.seals.total = 2;
var invalidDateStore = Ledger.createLedgerStore(createMemoryStorage());
invalidDateStore.save(invalidDateState);
var invalidDateResult = invalidDateStore.commit(
  dailyInput('daily:invalid-date:daily-lines-20', '2026-02-29')
);
var invalidDateAfter = invalidDateStore.getState();
assert('非法日期完成不会写入印章、完成键、奖励或里程碑',
  invalidDateAfter.seals.total === 2 &&
  invalidDateAfter.completedKeys.indexOf('daily:invalid-date:daily-lines-20') === -1 &&
  invalidDateAfter.unlocks.collections.indexOf('collection-aurora-tower') === -1 &&
  invalidDateResult.rewards.length === 0);
```

Then replay the same completion key with valid `2026-03-01` and assert it is accepted once, creates the third seal, records the key, and emits the daily plus collection unlock rewards.

- [ ] **Step 2: Run the focused store group and verify RED**

Run the browser URL:

```text
http://127.0.0.1:8801/tests/regressions.html?group=ledger-store&phase=invalid-date-red
```

Expected: the invalid completion is currently recorded and can unlock the 3-seal collection, so the new assertion fails for the intended reason.

- [ ] **Step 3: Validate the effective date before processing daily completions**

In `applyChallengeOutcome`, sanitize the daily record first. Treat a non-empty invalid explicit `source.dateKey`, an invalid daily record, or a mismatch between the explicit and sanitized daily dates as no valid daily completion date. Skip the entire daily completion mutation when no valid date exists:

```js
var sanitizedDaily = daily ? sanitizeDaily(daily) : null;
var rawDateKey = safeString(source.dateKey);
var dateKey = rawDateKey
  ? (isValidDateKey(rawDateKey) ? rawDateKey : '')
  : (sanitizedDaily ? sanitizedDaily.dateKey : '');
if (daily && (!sanitizedDaily.dateKey || dateKey !== sanitizedDaily.dateKey)) dateKey = '';

if (completion.scope === 'daily') {
  if (!dateKey) return;
  // existing completion-key, seal, and reward mutation
}
```

- [ ] **Step 4: Run focused GREEN**

Open:

```text
http://127.0.0.1:8801/tests/regressions.html?group=ledger-store&phase=invalid-date-green
```

Expected: `PASS`; invalid input makes no mutation, corrected replay is accepted exactly once, and all existing store assertions remain green.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/military-ledger-store.js tests/regressions.js
git commit -m "fix: reject invalid military completion dates"
```

---

### Task 2: Remove the Redundant Permanent-History Clone

**Files:**
- Modify: `tests/regressions.js`
- Modify: `src/military-ledger-store.js`

**Interfaces:**
- Consumes: `createLedgerStore(storage).save(state)` returning an isolated sanitized snapshot.
- Produces: `commit(input)` reuses that returned snapshot and still prevents callers from mutating internal state.

- [ ] **Step 1: Write the failing scan-budget regression**

Create a store with more than 1,000 permanent completion keys. Temporarily wrap `Array.prototype.forEach` in `try/finally`, counting only arrays whose entries match the permanent completion-key fixture. Commit one run completion and assert the full-history scan count does not include an additional post-`save()` clone. Preserve the existing aliasing assertions for `save`, `commit`, and `setActiveEffect`.

- [ ] **Step 2: Run focused RED**

Open:

```text
http://127.0.0.1:8801/tests/regressions.html?group=ledger-store&phase=clone-red
```

Expected: the scan-budget assertion fails because `commit()` discards the sanitized copy returned by `save()` and calls `sanitizeLedger(current)` again.

- [ ] **Step 3: Reuse the isolated state returned by `save()`**

Change only `commit()`:

```js
commit: function (input) {
  var result = applyChallengeOutcome(current, input);
  var savedState = save(result.state);
  return { state: savedState, rewards: result.rewards };
}
```

- [ ] **Step 4: Run focused GREEN and lifetime-history checks**

Open:

```text
http://127.0.0.1:8801/tests/regressions.html?group=ledger-store&phase=clone-green
```

Expected: `PASS`; the scan budget is lower, all three return values remain isolated, 1,028 permanent keys remain retained, and earliest replay remains rejected.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/military-ledger-store.js tests/regressions.js
git commit -m "perf: avoid duplicate ledger history clone"
```

---

### Task 3: Bust the Store Cache and Re-verify the Branch

**Files:**
- Modify: `index.html`

**Interfaces:**
- Consumes: the production `<script defer>` load order.
- Produces: a new URL for the corrected `military-ledger-store.js` while preserving load order.

- [ ] **Step 1: Update the production resource key**

Change:

```html
<script defer src="src/military-ledger-store.js?v=military-rewards"></script>
```

to:

```html
<script defer src="src/military-ledger-store.js?v=final-corrections-1"></script>
```

This is an explicit release-configuration correction; it has no standalone source-text regression.

- [ ] **Step 2: Run every focused browser group**

Require `PASS` for:

```text
challenge-core
ledger-store
ledger-ui
military
hard-drop
layout
drawer
legacy
```

- [ ] **Step 3: Run the complete fresh-origin browser suite**

Open:

```text
http://127.0.0.1:8801/tests/regressions.html?group=all&phase=final-corrections
```

Expected: summary `PASS`, zero failing assertions, and no relevant application warning/error.

- [ ] **Step 4: Run visible desktop and 390×844 QA**

Verify page identity, meaningful content, no framework overlay, no document overflow, ledger opening/tab switching, Endless start, five controls, hard-drop score change, and clean application console.

- [ ] **Step 5: Run repository checks**

```bash
git diff --check
git status --short
rg -n "TODO|TBD|FIXME" src index.html styles.css tests assets
```

- [ ] **Step 6: Commit Task 3**

```bash
git add index.html
git commit -m "fix: refresh military ledger store cache key"
```

- [ ] **Step 7: Stop before integration**

Report the green commits and final-review result. Do not merge, push, or publish until the user chooses an integration option.
