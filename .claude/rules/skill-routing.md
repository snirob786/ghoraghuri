# Skill and tool routing

Applies to every design change, update, bug fix and new feature in Ghoraghuri (bare React Native CLI, Android first, offline SQLite, no Expo).

## The rule

1. **Classify** the request with the cases below before editing. A request can match several cases: take the union.
2. **Invoke** each skill in the matched cases with the Skill tool, in the order shown. Remembering a skill, or having used it for an earlier request, does not count.
3. **Announce** in one line before the first edit: `Case: B1 + C3. Using: <skills>.`
4. **Report** at the end which skills ran, which were skipped and why, and what was not verified. Never say a skill was used if it was not loaded.
5. If a skill is missing, say so and use the closest one listed here. Do not install anything without asking.

The user's current message overrides this file. This file overrides a skill's defaults.

## How many skills

Combine skills that do different jobs (decide, design, build, verify). Do not stack skills that do the same job.

| Size | Example | Use |
|---|---|---|
| Small | label, colour, spacing, one-line fix | The case's **Lead** skill, then the finish gate |
| Medium | one screen, one behaviour change | **Lead + With**, then the finish gate |
| Large | new feature, several screens, data model | **Lead + With + Large adds**, then the finish gate |

Any change to money, stored data or navigation is at least Medium, however few lines it is.

## A. Design and UX

Impeccable commands are passed as arguments, e.g. `impeccable:impeccable` with `polish People screen`.

| Case | When | Lead | With | Large adds |
|---|---|---|---|---|
| A1 | New screen or page | `impeccable:impeccable` `shape` | `ui-ux-pro-max:ui-ux-pro-max` (react-native stack) | `superpowers:brainstorming` first, agent `impeccable:impeccable-finish-reviewer` last |
| A2 | "Better", "modern", redesign | `impeccable:impeccable` `critique`, then `polish` | `ui-ux-pro-max:ui-ux-pro-max`, `apple-design` | `frontend-design:frontend-design` for direction, agent `impeccable:impeccable-finish-reviewer` |
| A3 | Layout, hierarchy, what shows first | `impeccable:impeccable` `layout` | `ui-ux-pro-max:ui-ux-pro-max` | `impeccable:impeccable` `distill` |
| A4 | Looks broken: wrapping, clipping, overlap | `impeccable:impeccable` `adapt` | `superpowers:systematic-debugging` | `impeccable:impeccable` `harden` |
| A5 | Colour, type, spacing, tokens | `impeccable:impeccable` `colorize` or `typeset` | `ui-ux-pro-max:design-system` | agent `impeccable:impeccable-documenter` |
| A6 | Too plain or too loud | `impeccable:impeccable` `bolder` or `quieter` | `ui-ux-pro-max:ui-ux-pro-max` | `impeccable:impeccable` `delight` |
| A7 | Empty state, first run | `impeccable:impeccable` `onboard` | `impeccable:impeccable` `clarify` | `ui-ux-pro-max:ui-ux-pro-max` |
| A8 | Wording, names, errors, share or copy text | `impeccable:impeccable` `clarify` | `superpowers:test-driven-development` for generated text | `superpowers:brainstorming` if meaning changes |
| A9 | Forms and input | `ui-ux-pro-max:ui-ux-pro-max` | `impeccable:impeccable` `harden` | `superpowers:test-driven-development` |
| A10 | Motion, press feedback, gestures | `impeccable:impeccable` `animate` | `apple-design` (principles only, it is written for web) | `impeccable:impeccable` `optimize` |
| A11 | Accessibility, large text, contrast | `impeccable:impeccable` `audit` | `ui-ux-pro-max:ui-ux-pro-max` | `impeccable:impeccable` `adapt` |
| A12 | Logo, icon, store art | `ui-ux-pro-max:design` | `ui-ux-pro-max:brand` | `ui-ux-pro-max:banner-design` |
| A13 | A Figma link or file | `figma:figma-design-to-code` to build, `figma:figma-use` before writing to Figma | `impeccable:impeccable` `polish` | `figma:figma-generate-library` |

For every A case:
- Read `docs/superpowers/specs/assets/mockup-v2-screens.html` and `src/theme/tokens.ts` first. Keep the brand unless asked to change it.
- Read Impeccable's `reference/operate.md`, `reference/android.md` and `reference/craft-floor.md`. Use the `.native` variant of a reference where one exists.
- Reuse `src/ui/` components. Put the summary before the details.
- UI/UX Pro Max advises. Where it conflicts with the brand or the approved mockup, they win.

## B. Features and updates

| Case | When | Lead | With | Large adds |
|---|---|---|---|---|
| B1 | New feature with UI | `superpowers:brainstorming` | `superpowers:test-driven-development`, `ponytail:ponytail`, plus the matching A case | `superpowers:writing-plans`, then `superpowers:executing-plans` |
| B2 | Update to existing behaviour | `superpowers:test-driven-development` | `ponytail:ponytail`, plus A if anything visible changes | `feature-dev:feature-dev` |
| B3 | Unclear or conflicting request | `superpowers:brainstorming` | Ask with AskUserQuestion | `superpowers:writing-plans` |
| B4 | Several independent tasks | `superpowers:writing-plans` | `superpowers:dispatching-parallel-agents` | `superpowers:subagent-driven-development`, `superpowers:using-git-worktrees` |
| B5 | Feature ideas, competitors, growth | `viral-feature-advisor` | `find-similar-websites` | `go-to-market`, `phase-reorganizer` |

When the request is already clear, brainstorming is a short stated design, not an interview. Ask only about decisions that change what gets built.

## C. Engineering

| Case | When | Lead | With | Large adds |
|---|---|---|---|---|
| C1 | Bug, crash, failing test | `superpowers:systematic-debugging` | `superpowers:test-driven-development` (failing test first) | agent `pr-review-toolkit:silent-failure-hunter` |
| C2 | Money: balances, budget, personal money, settle | `superpowers:test-driven-development` | `code-review` | agent `pr-review-toolkit:pr-test-analyzer` |
| C3 | Navigation, routes, params, Back | `superpowers:test-driven-development` | Walk the route on the phone | `code-review` |
| C4 | Schema, storage path, backup, restore | `superpowers:test-driven-development` (upgrade from the old version) | `code-review`, agent `pr-review-toolkit:silent-failure-hunter` | `security-review` |
| C5 | Types or module boundaries | `ponytail:ponytail` | TypeScript LSP | agents `pr-review-toolkit:type-design-analyzer`, `feature-dev:code-architect` |
| C6 | Refactor, cleanup | `simplify` | `ponytail:ponytail-review` | `ponytail:ponytail-audit` |
| C7 | Slow screen, list or startup | `impeccable:impeccable` `optimize` | `superpowers:systematic-debugging` | measure on the phone before and after |
| C8 | Gradle, native dependency, APK | `chrisbanes-skills:gradle-run` | `superpowers:systematic-debugging` on failure | `security-review` for a new dependency |
| C9 | Kotlin under `android/` | `chrisbanes-skills:kotlin-api-design` | `chrisbanes-skills:kotlin-concurrency-and-flow` if async | `chrisbanes-skills:gradle-run` |
| C10 | Permissions, secrets, external input | `security-review` | `code-review` | agent `pr-review-toolkit:silent-failure-hunter` |
| C11 | Find how something works | Grep and Read | agent `Explore` if it spans many files | agent `feature-dev:code-explorer` |

## D. Review, git and handover

| Case | When | Lead | With |
|---|---|---|---|
| D1 | Review requested, or a Large change is done | `code-review` | `superpowers:requesting-code-review` |
| D2 | Review feedback received | `superpowers:receiving-code-review` | `superpowers:test-driven-development` |
| D3 | Commit requested | `commit-commands:commit` | finish gate first |
| D4 | Push or PR requested | `commit-commands:commit-push-pr` | `pr-review-toolkit:review-pr` |
| D5 | Merge a finished branch | `superpowers:finishing-a-development-branch` | finish gate first |
| D6 | End of session | `handover` | none |
| D7 | Edit this rule or write a skill | `superpowers:writing-skills` | `update-config` if a hook is needed |

## Shipping (standing permission from the user)

Every change that has passed the finish gate is shipped without asking again:

1. Work on a branch, never directly on `develop` or `main`. Name it `feat/...`, `fix/...` or `chore/...`.
2. Run all the testing that applies first: the finish gate, plus `npx eslint <changed files>`. Do not ship while anything fails. A test that fails only in the full run must be rerun and the flake reported, not hidden.
3. Commit only the files that belong to the change, by naming them (`git commit -- <paths>`). Never sweep in other staged or untracked files, generated folders (`.expo/`, `android/` leftovers) or secrets.
4. Push the branch to GitHub (`git push -u origin <branch>`).
5. Merge it into `develop` with `--no-ff` and push `develop`.
6. Stop and ask instead of shipping when: tests or types fail, the merge conflicts, the change touches release signing or secrets, or it would go to `main`. Never force-push. Never merge to `main` unasked.
7. Report the branch, the commit, the test result and what was not verified.

D3, D4 and D5 apply for the mechanics; this rule replaces their "when requested" trigger.

## Best combinations

Run left to right.

| Request | Cases | Order |
|---|---|---|
| New screen with data, e.g. person details | B1 + A1 + C2 + C3 | brainstorming → impeccable `shape` → UI/UX Pro Max → TDD → code-review → phone → verification |
| Redesign a screen | A2 + A3 | impeccable `critique` → UI/UX Pro Max → impeccable `layout` and `polish` → phone → finish-reviewer → verification |
| Change what Share or Copy sends | B2 + A8 | impeccable `clarify` → TDD → phone → verification |
| New money field | B1 + C2 + C4 + A9 | brainstorming → TDD (maths, upgrade, backup) → form design → code-review → phone → verification |
| "It looks weird" | A4 + C1 | phone screenshot → systematic-debugging → impeccable `adapt` → phone → verification |
| Works in Jest, fails on the phone | C1 + C3 or C8 | logcat → read the native library's source → failing test that mimics the device → fix → phone |

## Which tool

| Need | Best tool | Notes |
|---|---|---|
| Read, edit | Read, Edit, Write | Not sed or scripts for small edits |
| Types, references | TypeScript LSP, `npx tsc --noEmit` | |
| Logic and screens | `npx jest` | Node is not Hermes: passing here does not prove it works on the phone |
| Lint | `npx eslint <changed files>` | |
| Build | `cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a` | No EAS |
| Install | `adb install -r <apk>` | Only when asked. Never uninstall or clear app data |
| See and tap | mobile-mcp | List elements to tap, screenshot to judge visuals. Never change the user's trips to test |
| Crashes | `adb logcat` | |
| Mirror the phone for the user | scrcpy | |
| Library behaviour | installed source in `node_modules`, then Context7, then WebSearch | The installed version is the truth |
| Decision only the user can make | AskUserQuestion | |
| GitHub | `gh`, `git` | Shipping follows the Shipping rule below; push nothing else unasked |

## Finish gate (every change)

Invoke `superpowers:verification-before-completion`, then:

1. `npx tsc --noEmit` and `npx jest` pass.
2. Money, data and navigation changes have a test that failed before the fix or feature.
3. Visible changes were seen on the phone, including long names and large text (restore the font size afterwards). If the phone is unavailable or locked, say "not seen on device" and do not call it done.
4. Every screen, export and text that shows a changed number or term was updated.
5. The report follows step 4 of the rule.

## Installed but not for routine use

| Skill | Use only when |
|---|---|
| `superdesign:superdesign` | The user asks for it and approves uploading project context |
| `expo:*` | Never, unless the project returns to Expo |
| `ui-ux-pro-max:ui-styling`, `css-micro-interactions`, `react-motion`, `scroll-animation-gsap`, `webgl-three`, `modern-web-guidance:*`, Playwright | A web frontend is added |
| `chrisbanes-skills:compose-*` | A screen is written in Jetpack Compose |
| `ui-ux-pro-max:slides`, `dataviz`, `artifact-design`, `artifact-diagramming` | Slides, charts or shareable mockups are requested |
| `stripe:*`, `revenuecat:*`, Firebase | Payments or a backend are explicitly requested |
| `code-review` at `max` or `ultra`, Workflow | The user asks by name |
