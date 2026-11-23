import { render, screen } from '@testing-library/react-native';
import { Avatar } from '../../src/ui/Avatar';
import { faceStyle } from '../../src/ui/Face';
import { OwesBar, barFraction } from '../../src/ui/OwesBar';

describe('faces', () => {
  it('gives the same person the same face every time, and different people a mix', () => {
    expect(faceStyle('m-ayon')).toEqual(faceStyle('m-ayon'));
    const styles = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => faceStyle(`member-${id}`).hair));
    expect(styles.size).toBeGreaterThan(1);
  });

  it('is decoration, so screen readers skip it', async () => {
    await render(<Avatar id="m-ayon" name="Ayon" />);
    expect(screen.getByTestId('face', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true);
  });
});

describe('who-owes bar', () => {
  it.each([
    [-1584000, 1584000, -1],
    [396000, 1584000, 0.25],
    [0, 1584000, 0],
    [500, 0, 0],
  ])('balance %d against the largest %d fills %d of its side', (balance, max, f) => {
    expect(barFraction(balance, max)).toBeCloseTo(f, 3);
  });

  it('grows left for owes and right for gets, and is hidden from screen readers', async () => {
    await render(
      <>
        <OwesBar balance={-1000} max={1000} />
        <OwesBar balance={500} max={1000} />
      </>,
    );
    const [owes, gets] = screen.getAllByTestId('owes-bar-fill', { includeHiddenElements: true });
    expect([owes.props.style].flat(Infinity).find((s: any) => s && s.right === '50%')).toBeTruthy();
    expect([gets.props.style].flat(Infinity).find((s: any) => s && s.left === '50%')).toBeTruthy();
    expect(screen.getAllByTestId('owes-bar', { includeHiddenElements: true })[0].props.accessibilityElementsHidden).toBe(true);
  });
});
