'use client';
import { formatTaka } from '@core/money/taka';
import { ownerSentence, perPersonFigure, personalMoneyText } from '@core/summary/format';
import Link from 'next/link';
import { useTrip } from '@/lib/trip';
import { Balance, CategoryBar } from '@/lib/ui';

export default function Overview() {
  const { tour, summary: s, role } = useTrip();
  const me = role.meId;
  const o = ownerSentence(s, me ?? undefined);
  const to = o.to ? `${o.to} ` : '';
  const waiting = s.waiting.expenses.length + s.waiting.transfers.length;
  const each = perPersonFigure(s).each;
  const personal = me ? personalMoneyText(s.personal[me]) : null;

  return (
    <>
      <p className="say">
        {!me ? 'You are looking at this trip'
          : o.kind === 'owe' ? <>You owe {to}<span className="neg">{formatTaka(o.amount)}</span></>
          : o.kind === 'owed' ? <>You are owed <span className="pos">{formatTaka(o.amount)}</span></>
          : o.kind === 'settled' ? 'All settled' : 'You are even'}
      </p>
      {s.payments.length > 0 && <Link className="btn wide" href={`/t/${tour.id}/settle`}>Settle up</Link>}
      {!s.addsUp && <p className="note bad">The balances do not add up. Check the expenses on the phone.</p>}
      {s.needsPayer.length > 0 && <p className="note">{s.needsPayer.length} expense{s.needsPayer.length === 1 ? ' has' : 's have'} no one marked as paying.</p>}
      {waiting > 0 && (
        <p className="note">
          {waiting} {waiting === 1 ? 'entry is' : 'entries are'} waiting for a treasurer and not counted yet.{' '}
          {role.runsMoney && <Link href={`/t/${tour.id}/approvals`}>Review them</Link>}
        </p>
      )}

      <h2>Spending</h2>
      <p>
        <b>Total {formatTaka(s.budget.spent)}</b>{each !== null && <> · {formatTaka(each)} each</>}
        {s.budget.total > 0 && <><br />Budget {formatTaka(s.budget.total)} · {s.budget.left < 0 ? <span className="neg">over by {formatTaka(-s.budget.left)}</span> : <>{formatTaka(s.budget.left)} left</>}</>}
      </p>
      <CategoryBar expenses={s.expenses} />
      {personal && <p className="sub">{personal}</p>}

      <h2>Balances</h2>
      <ul className="list">
        {s.members.filter((m) => !m.removed).map((m) => (
          <li className="row" key={m.id}>
            <div>{m.id === me ? 'You' : m.name}{m.isPotHolder && <span className="tag">Treasurer</span>}</div>
            <Balance p={s.balances[m.id] ?? 0} />
          </li>
        ))}
      </ul>
    </>
  );
}
