import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react-native';
import { MapPin } from 'lucide-react-native';
import { EmptyState } from '../../src/ui/EmptyState';
import { Icon } from '../../src/ui/Icon';
import { Logo } from '../../src/ui/Logo';

describe('graphics', () => {
  it('renders Logo, Icon and EmptyState', async () => {
    await render(
      <>
        <Logo />
        <Icon icon={MapPin} />
        <EmptyState title="No expenses yet" body="Add the first one." />
      </>,
    );
    expect(screen.getByText('No expenses yet')).toBeTruthy();
  });
});

describe('the logo', () => {
  it('draws the ৳ as the same vector outline as the app icon, so it needs no Bengali font', async () => {
    const script = fs.readFileSync(path.join(__dirname, '../../scripts/generate-icons.mjs'), 'utf8');
    const taka = script.match(/const TAKA = '([^']+)'/)![1];
    await render(<Logo />);
    expect(screen.UNSAFE_root.findAll((n: { props: { d?: string } }) => n.props.d === taka).length).toBeGreaterThan(0);
    expect(screen.UNSAFE_root.findAll((n: { props: { fontFamily?: string } }) => String(n.props.fontFamily ?? '').includes('Bengali'))).toHaveLength(0);
  });
});
