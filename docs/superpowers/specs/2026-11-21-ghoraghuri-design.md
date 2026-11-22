# Ghoraghuri (ঘোরাঘুরি): Design

Date: 2026-11-21. Status: draft for approval (revised 2026-11-21: MVP is a single-user app, owner adds members, tour details copy as text).

Items marked **[Decided]** were stated by the owner. Items marked **[Call]** are the writer's choices, to be checked.

## 1. Intent and why

The owner runs group trips with friends and tracks money in one Google Sheet per trip (examples: "Bandarban Tour (11/12/25) Budget", "Couple Rangamati Tour (25/12/25) Budget"). Each new trip means finding the sheet, adding rows, writing formulas, checking each person's share, and repeating that for every trip. The two existing sheets already contain mistakes: one person's balance is off by ৳380 in both sheets, "Totals → Due" cells point at the wrong column, and one trip is ৳230 short with no one assigned as payer.

Ghoraghuri is a mobile app (Android and iPhone) that replaces the sheets. Creating a tour is one button. The **tour owner** (the one person who runs the trip's money, like the owner does today with the sheet) adds members and records contributions and expenses; the app does all balance maths, shows spending by category, and shows a short list of payments to settle. Everyone else in the tour can see their share and balance but cannot change anything. The numbers can never silently disagree.

**Phasing [Decided]:** the MVP is a single-user app: one phone, the tour owner's. All data is stored on that phone (local database, no accounts, no server). The owner adds the other people to each tour by name, and shares the numbers with the group by copying tour details as text into Facebook or WhatsApp. Becoming a shared app, with friends signing in and seeing tours on their own phones, is the next phase, after the money logic is proven.

**Success:** the owner and friends stop using spreadsheets for trips; every balance on every screen is right; after a trip, settling up takes minutes, not a chat argument.

## 2. Goals

1. **[Decided]** One-tap tour creation; no formulas, no setup.
2. **[Decided]** Record each person's contributions to the shared pot and each expense paid; compute per-person share, paid, and remaining balance or due, and totals.
3. **[Decided]** Summary of spending per category.
4. **[Decided]** One owner per tour has all editing rights: add members, change tour data, record expenses and contributions. Other members cannot change anything.
5. **[Decided]** Data stored locally on the device for now.
6. Settle-up screen: a short list of payments to zero everyone out; the owner marks each as paid.
7. Every change by the owner is recorded in an activity log (what, old value, new value, when), so history is never silently rewritten. **[Call]**
8. Android and iPhone from one codebase **[Decided]**.
9. **[Decided]** Copy a tour's expense details as plain text, to paste into a Facebook or WhatsApp group chat (a Copy button, plus the phone's share sheet). This is how friends see the numbers in the MVP.
10. **[Next phase, design for it now]** Friends sign in with Google and see their tours read-only, live. The v1 data model must not block this (stable ids per person, per tour, per record).

## 3. Non-goals

- Currencies other than taka (৳) in v1. **[Call]**
- Moving real money inside the app (no bKash/Nagad API payment). The app only shows the amount and lets the payer open their payment app or mark cash. **[Call]**
- Receipt photo scanning, budgets/forecasting, web version, ads.
- Chat. (An earlier mockup showed a Chat tab; it is dropped. **[Call]**)
- In v1: accounts, Google sign-in, cloud sync, invites by code or link, push notifications, and friends editing. These belong to the next phase. **[Decided]** (local storage first).

## 4. Anti-goals (a failure even if it "works")

- Any screen whose numbers disagree with another screen.
- Silent edits: a change that is not in the activity log.
- Requiring friends to install, sign up, and learn anything complicated before they can see the tour.
- Feeling like accounting software. Tone is friendly and plain.

## 5. Users and roles

- **Owner [Decided]:** the person who creates the tour. The only one who can add or remove members, edit tour details, and add, edit, or delete expenses, contributions, and payments. In v1 the owner is simply the phone's user, so there is no sign-in. A tour has exactly one owner; handing ownership to another person is a next-phase feature. **[Call]**
- **Member [Decided]:** a person listed in the tour (a name, and later a linked account). Members have no editing rights. In v1 members do not use the app at all; they are named entries the owner manages. In the next phase a member signs in with Google and sees the tour read-only.
- **Guest:** not a separate role anymore. Anyone without an account is just a member with no linked account; in v1 that is everyone except the owner. **[Call]**

Every change is attributed to the owner in the activity log.

## 6. Core behavior

**Tour:** name, date range, members (including guests), expenses, contributions, activity log. Currency is ৳.

**Expense:** amount (whole taka, 2 decimals allowed), title, category, who paid (one person), who shares it. Default split is equal among all members in the tour; can be restricted to selected people or set to custom amounts. Date defaults to today.

**Shared pot [Decided]:** the owner's trips work like this: friends hand money to one or more **pot holders** (for example Sagar Da), and the pot holder pays vendors. A tour can have one or more pot holders, chosen by the organizer. An expense's payer is normally a pot holder, but any member can pay out of pocket and the same maths still works.

**Transfer (money moved between two people):** one record type covers both contributions into the pot ("Ayon gave Sagar ৳3,500") and settle-up payments ("Sagar paid Dip ৳500"). Fields: from, to, amount, date, note, and for settle-up payments a confirmed flag.

**Balance:** for each person, `expenses they paid + transfers they sent − transfers they received − their share of all expenses`. Positive means they are owed; negative means they owe. Worked example (the owner's Bandarban sheet): Sagar is the pot holder. Nirob, Ayon, Arif and Dip give him ৳3,560, ৳3,500, ৳3,900 and ৳3,000 (total ৳13,960). He pays all ৳23,080 of expenses. Each of the 5 shares is ৳4,616. Ayon: 0 + 3,500 − 0 − 4,616 = −1,116 (owes). Sagar: 23,080 + 0 − 13,960 − 4,616 = +4,504 (owed). These match the sheet; the five balances sum to ৳0. The sheet's separate "Others bill" row is not modelled; it was ambiguous.

**Pot cash:** for each pot holder, `transfers received − expenses paid by them − transfers they sent onward`. A positive number is cash they should still be holding; a negative number is money they spent from their own pocket. Shown on the tour overview as "Pot: ৳X left" (this surfaces the ৳230 shortfall in the Rangamati sheet as a plain number). All balances sum to zero; the app enforces this by calculation (never entered by hand) and shows a warning state if it ever fails.

**Rounding:** shares are integers of the smallest unit (paisa). When an amount does not divide evenly, the remainder paisa are distributed deterministically so shares always sum exactly to the expense. **[Call]**

**Categories:** Food, Transport, Stay, Activities, Other, plus user-added. Summary screen totals by category as a segmented bar and list.

**Settle up:** after all contributions, computes a short list of payments (pot holders refund members who contributed more than their share and collect from those who contributed less; members can also owe each other directly) (greedy matching of largest creditor with largest debtor, over the balances above). The owner records each payment as paid (one step; there is no separate receiver confirmation in v1). Recorded payments change balances; settled state is visible per tour.

**Data warning:** the tour shows "Needs a payer" if an expense loses its payer (for example, the payer was removed), and shows "Pot is short ৳X" when a pot holder has paid out more than they received. Settle-up is flagged, not blocked.

**Activity log [Call]:** append-only record of every create, edit, delete, and payment by the owner: action, old and new values, timestamp. The owner cannot edit or delete entries. It exists to answer friends' "why did my number change?" and replaces the sheet's invisible edits.

**Storage:** all data lives in a local database on the phone (v1). Works fully offline. The data survives app restarts; backup and restore (export a tour file, or later cloud sync) is a builder decision, but losing a trip's records because of a lost phone must be considered. **[Call]**

## 7. Screens (see approved mockup `assets/mockup-v2-screens.html`)

1. Tours list with an overall owed/owe sentence and warnings. (The "Join" invite row and sign-in screen in the mockup are next phase.)
2. Tour overview: balance sentence first, "Settle up" button, total and per-person share, category bar, per-person balances, pot status.
3. Expenses list grouped by day with category filter; changed items are labeled.
4. Add/edit expense: amount, title, category, who paid, split preview that must add up.
5. Record money in: a contribution from a member to a pot holder. (Not yet drawn; extend the v2 style.)
6. Settle up: payments with "Pay with bKash" (opens the app if installed) and "Paid cash", each recorded by the owner.
7. Empty new tour with first-step guidance and "add members" progress.
8. People tab: members, pot holders, add or remove (owner only). Replaces the earlier Invite screen for v1; the Invite screen in `mockup-v1-invite-and-people.html` is next phase.
9. Copy/share tour details: plain text to the clipboard or the phone's share sheet, so it pastes cleanly into WhatsApp and Facebook (Bangla and the ৳ sign must survive). **[Decided 2026-11-22]** It contains tour totals only: name, dates, number of people, budget, total expenses, balance left, spending per category and, in the full version, each shared expense's title and amount. It never contains anyone's balance, share, payer, settlement, treasurer cash or personal money.
10. Activity log list per tour.
11. Person details **[Decided 2026-11-22]**: tapping a person in Balances or People opens their page: position first, then how the balance adds up, what they pay or get to settle, personal money and expenses, their share of each expense, and money given and received.
12. Edit tour **[Decided 2026-11-22]**: from the Overview header: change name and dates (logged), or delete. Delete confirms with what will be lost and offers Backup, then permanently removes that tour with its people, expenses, money entries and activity log in one transaction. This is the one exception to the append-only log.

Members' view (read-only, with the same screens minus every edit control) is next phase.

## 8. Brand and design

- **Name [Decided]:** Ghoraghuri (ঘোরাঘুরি). **Logo [Decided]:** B, a map pin holding the taka sign on a teal rounded square (SVG source in the mockup file `shared-mockup-v2.html`, symbol `gB`).
- **Colors:** Lake Teal `#0F766E` (brand), Deep Forest `#0B2F2E` (text), Marigold `#F5A623` (primary action, dark text on it), Sand `#FAF6EE` (background), "gets back" green `#0A6B45`, "owes" red `#B42328`. Owed and owing are never shown by color alone: amounts carry +/− and words.
- **Type:** Plus Jakarta Sans for Latin; Noto Sans Bengali for Bangla. Money is the boldest thing on screen; tabular numerals.
- **Principles:** answer first (each screen starts with what *you* owe or are owed, in words); one list with dividers instead of stacks of cards; drawn SVG icons in one stroke weight; tap targets at least 44px; primary actions in thumb reach; text at least 12px.
- Android and iPhone should each follow their platform conventions for system UI (back gesture, share sheet) while sharing this visual identity. **[Call]**

## 9. Technology (all **[Call]** unless marked)

- **Both phones from the start [Decided]:** Android and iPhone ship together. iPhone builds and TestFlight need an Apple developer account ($99/year); Play Store release needs a Google Play account (one-time $25). Direct Android installs work for early testing.
- **Cross-platform:** Expo (React Native) with TypeScript. The owner develops on Windows, so iOS builds go through Expo's cloud build service.
- **Storage [Decided: local for now]:** an on-device database (SQLite through Expo) holding tours, members, expenses, transfers, and the activity log. No backend, no accounts, no Firebase in v1.
- **Next phase (not built now):** Google sign-in and a cloud database so members see tours read-only. v1 records must carry stable unique ids and a per-record updated time so they can be uploaded later without rework. Which cloud service is left open.
- **Money maths:** a small pure, thoroughly unit-tested module (integer paisa, split, balances, settle-up), independent of UI and storage. This is the part that must never be wrong.
- **Languages:** English first; Bangla text must render correctly everywhere. A full Bangla UI translation is a later step.

## 10. Constraints

- Owner is the only developer; the plan should be incremental: money module first, then the local tour flow, then sharing summaries, then the cloud phase.
- v1 needs no internet, no server cost, and no accounts.
- No payment processing, so no payment compliance burden.

## 11. Left to the builder

Navigation library, state management, test tooling, exact local schema, backup/export approach, notification behavior (next phase), share-summary format, and the build order beyond the constraint above.

## 12. Further calls made after the builder check (all **[Call]**)

- **Mockups live in the repo:** `docs/superpowers/specs/assets/mockup-v2-screens.html` (approved visuals, includes logo symbol `gB`) and `mockup-v1-invite-and-people.html` (only for the Invite and People screens, which v2 does not redraw; restyle them in v2's language).
- **Members without accounts:** only the owner records anything, so no confirmation flow is needed. When the cloud phase arrives, the owner links a member's Google account to their existing record; balances do not change.
- **Custom splits:** entered as exact amounts that must sum to the expense. No percentages or shares in v1. Save is disabled until they add up.
- **Edit/delete after settlement:** allowed for the owner. Confirmed payments stay on record, balances are recomputed from all expenses and payments, and settle-up is recalculated, so the tour shows "reopened" if money is owed again. Every such change is logged.
- **Payer is required** when adding an expense. "Needs a payer" only appears if the payer is later removed from the tour or on data brought in from outside; settle-up is flagged but not blocked.
- **Importing the old sheets** is out of v1. A one-time entry of past trips is manual.
- **Removing a member:** the owner can remove a member only when that member's balance is zero; otherwise the app asks to settle first. Their history and log entries stay.
- **Settle-up claim:** the algorithm gives a small number of payments (greedy matching), not a proven minimum. UI copy says "a few payments", not "fewest". Revisit if tours get large.
- **Scale:** up to about 15 people per tour, a few dozen tours per person.
- **bKash:** "Pay with bKash" only opens the bKash app. No number or amount is prefilled and no payee number is stored.
