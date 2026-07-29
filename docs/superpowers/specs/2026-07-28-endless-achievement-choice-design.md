# Endless Achievement Choice Design

## Goal

Let each player choose whether Endless mode includes the military achievement system. The first-time default is a pure score-only Endless experience. Story mode always keeps its achievements, items, easter eggs, rewards, and story progression.

## Player Experience

The Endless rules dialog includes a clearly labeled radio group with two options:

- **Pure Endless** — score, level, cleared lines, Guinness target progress, and local high scores remain active. No daily-order progress, run challenge, military medal, archive unlock, reward popup, achievement sound, or achievement-driven board mutation is produced by the run.
- **Military Endless** — preserves the current Endless achievement behavior, including daily orders, run challenges, medals, unlocks, reward feedback, and reward sounds.

Pure Endless is selected the first time a player opens Endless mode. The chosen option is saved locally and preselected on later visits. The player can change it in the Endless rules dialog before confirming the run. The confirmed choice is fixed for that run.

The Story rules dialog does not show this choice. Story mode always runs with achievements enabled. Its existing achievement-clear toggle remains Story-only.

## UI Boundaries

- Add the Endless achievement choice inside the existing rules dialog instead of adding another modal.
- Hide the choice for Story mode.
- When Pure Endless is selected, hide the in-run military challenge card and do not show military reward feedback.
- The main menu's daily-order card and the military ledger remain available outside a Pure Endless run so players can inspect progress earned in Story or Military Endless.
- High-score and Guinness challenge UI remain unchanged in both Endless variants.

## State and Persistence

Store one boolean preference under `dual-mode-endless-military-enabled:v1`: whether Endless military achievements are enabled. Persist only the literal strings `true` and `false`.

- Missing, malformed, or unreadable preference defaults to `false` (Pure Endless).
- Storage write failure does not block play; the current selection applies for the run and the next visit falls back safely.
- Starting or restarting an Endless run copies the confirmed preference into run state.
- Story mode ignores the preference and always enables achievement processing.

## Achievement Processing Boundary

Pure Endless does not create an active challenge tracker. Gameplay events and run-ending events therefore cannot update daily progress, add completion keys, award seals or medals, unlock archive entries, enqueue feedback, or play military reward sounds.

Military Endless and Story mode continue through the existing challenge tracker, ledger commit, reward queue, and audio paths without changing reward order or persistence behavior.

## Compatibility

The change does not alter:

- Endless scoring, speed, seven-bag behavior, controls, hard-drop animation, pausing, game-over handling, or high scores.
- Story chapters, items, easter eggs, achievement board clearing, dialogue, endings, or rewards.
- Previously earned military records or unlocks.

## Test Strategy

Add browser regressions that first fail against the current behavior, then verify:

1. A first-time Endless rules dialog defaults to Pure Endless.
2. Pure Endless has no run challenge, does not advance daily progress, emits no military rewards or sounds, and does not record a run-ending medal.
3. Pure Endless still updates score and Endless high scores.
4. Military Endless preserves daily/run completion, reward, sound, and ledger behavior.
5. The chosen Endless preference survives app recreation; invalid or inaccessible storage defaults safely to Pure Endless.
6. Story mode remains achievement-enabled regardless of the Endless preference.
7. The Endless choice is visible only in Endless rules, while the Story achievement-clear control remains Story-only.

Run the focused military and mode groups, then the complete browser regression suite and visible desktop/mobile smoke checks.
