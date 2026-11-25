# Advance payments and part-paid expenses

## Why
A hotel is booked with an advance and the rest is paid at checkout. Transport may be paid by several people. The app
had one payer per expense, treated as paid in full on the day it was logged.

## Rules
1. An expense has a cost, the people it covers (`shares`) and a list of **payments** (who, how much, when, kind).
2. The **whole cost is shared from day one**: 4,000 for 5 people is 800 each, whether or not it is paid yet.
3. Each payer is credited what they actually paid. Balance = paid - share (+ money given - money received).
4. **Still due** = cost - paid so far. It is a debt to the seller, not to a person. Members' balances plus still due add
   up to zero (`addsUp` means `sum(balances) + due === 0`).
5. While anything is still due, settle-up payments are not proposed: who owes whom is not final until the sellers are paid.
6. Shares are equal by default. "Custom amounts" lets the treasurer set each person's share; they must add up to the cost.

## Worked example (five people share both hotels)
| | Cost | Share each | Advance | Still due |
|---|---|---|---|---|
| Hotel A | 4,000 | 800 | 2,000 (P) | 2,000 |
| Hotel B | 10,000 | 2,000 | 3,000 (me) | 7,000 |

Me: 3,000 - 2,800 = +200. P: 2,000 - 2,800 = -800. The other three: -2,800 each. Together -9,000, which is the 9,000 still due.
When the 9,000 is paid at checkout it is added as `balance` payments; due falls to 0 and settle-up appears.

## Storage
- `expenses.payments` (JSON text, nullable), like `shares`. NULL on old rows: they count as paid in full by `payerId`.
  An empty list means booked, nothing paid yet.
- `payerId` stays: the first payer, or null while nothing is paid. It is still the payer for personal expenses.
- Backup format version 2 carries payments. This build reads versions 1 and 2; older builds refuse 2.
- Cloud: `supabase/migrations/20261126000000_advance_payments.sql` adds the column, lets phones write it and moves a merged
  person's payments to the kept person.

## Known limits (decided)
- The tour budget counts the whole committed cost as spent, not only what has been paid.
- A phone on an older build that edits an expense's amount or payer will leave the server's `payments` out of step.
  Update every phone on a shared trip before using advances.
- The invite preview uses the first payer only to decide whether to show an expense title.
