import {fireEvent, render, screen} from '@testing-library/react-native';
import {ScrollView, Text} from 'react-native';
import {Receipt} from 'lucide-react-native';
import {AddMenu, useAddButtonScroll} from '../../src/ui/AddMenu';

function Page() {
  const fab = useAddButtonScroll();
  return (
    <>
      <ScrollView testID="list" onScroll={fab.onScroll}>
        <Text>Rows</Text>
      </ScrollView>
      <AddMenu
        compact={fab.compact}
        hidden={fab.hidden}
        options={[
          {
            key: 'e',
            title: 'Shared expense',
            where: 'Split',
            icon: Receipt,
            onPress: () => {},
          },
        ]}
      />
    </>
  );
}

const scrollTo = (y: number) =>
  fireEvent.scroll(screen.getByTestId('list'), {
    nativeEvent: {
      contentOffset: {y},
      contentSize: {height: 2000},
      layoutMeasurement: {height: 800},
    },
  });

describe('the + button while the page scrolls', () => {
  it('shows "+ Add" at the top of the page', async () => {
    await render(<Page />);
    expect(screen.getByRole('button', {name: 'Add menu'})).toBeTruthy();
    expect(screen.getByText('+ Add')).toBeTruthy();
  });

  it('moves out of the way while scrolling down, so it does not cover amounts', async () => {
    await render(<Page />);
    await scrollTo(300);
    expect(screen.queryByRole('button', {name: 'Add menu'})).toBeNull();
  });

  it('comes back, folded to a plus, when scrolling up', async () => {
    await render(<Page />);
    await scrollTo(300);
    await scrollTo(200);
    expect(screen.getByRole('button', {name: 'Add menu'})).toBeTruthy();
    expect(screen.queryByText('+ Add')).toBeNull();
  });

  it('comes back at the end of the page, where there is room under the last row', async () => {
    await render(<Page />);
    await scrollTo(600);
    await scrollTo(1200);
    expect(screen.getByRole('button', {name: 'Add menu'})).toBeTruthy();
  });
});
