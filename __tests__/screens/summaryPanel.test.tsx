import { render } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SummaryPanel } from '../../src/ui/Summary';

async function panel() {
  const view = await render(
    <SummaryPanel>
      <Text>Content</Text>
    </SummaryPanel>,
  );
  return view.toJSON() as any;
}

describe('Summary panel wash', () => {
  // On Android a percentage size on an absolute child resolves inside the padding, which drew a dark rectangle.
  it('is pinned to the panel edges instead of sized as a percentage of the padded box', async () => {
    const style = StyleSheet.flatten((await panel()).children[0].props.style);
    expect(style).toMatchObject({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 });
    expect(style.width).toBeUndefined();
    expect(style.height).toBeUndefined();
  });

  it('runs top to bottom, so the top edge is one colour with the header above it', async () => {
    const find = (node: any): any =>
      node?.props?.name === 'panelWash' ? node : node?.children?.map(find).find(Boolean);
    const wash = find(await panel());
    expect(String(wash.props.x2)).toBe('0');
    expect(String(wash.props.y2)).toBe('1');
  });
});
