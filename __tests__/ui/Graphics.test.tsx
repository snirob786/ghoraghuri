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
