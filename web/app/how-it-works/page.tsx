import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'How it works · Ghoraghuri' };

export default function HowItWorks() {
  return (
    <>
      <h1>How it works</h1>
      <ol className="list" style={{ paddingLeft: 0 }}>
        <li className="row"><div><b>1. Make a trip and add your friends by name.</b></div></li>
        <li className="row"><div><b>2. Everyone logs what they paid, even offline.</b><small>The app syncs when you are back online.</small></div></li>
        <li className="row"><div><b>3. Send each friend their link.</b><small>They see what they owe, and can join to log their own expenses.</small></div></li>
        <li className="row"><div><b>4. Settle up with bKash or cash.</b></div></li>
      </ol>

      <h2>Who can edit what?</h2>
      <p>The trip owner can change everything. Everyone else can change the expenses and payments they added themselves. A treasurer approves what others add to the tour budget; until then it shows as &quot;Waiting for treasurer&quot; and counts nowhere. Your own personal expenses count straight away.</p>

      <h2>What happens when Ayon joins?</h2>
      <p>If the owner added &quot;Ayon&quot; by name, Ayon picks that name when he opens the link, and the owner approves it. Nothing about the money changes: every expense and balance stays exactly as it was, now with Ayon&apos;s account on it. If someone ends up listed twice, the owner merges the two into one.</p>

      <h2>Is my data private?</h2>
      <p>Only people in a trip can see it. Your personal money is seen only by you, the owner and the trip&apos;s treasurers. A personal link shows only your own figures and the trip totals, never anyone else&apos;s balance. Search never shows anyone&apos;s email or phone number.</p>
    </>
  );
}
