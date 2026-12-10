import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Tooltip, TooltipContent, TooltipTrigger } from '../../../../index';

function Harness() {
  return (
    <Tooltip>
      <TooltipTrigger>Hover me</TooltipTrigger>
      <TooltipContent>Tip text</TooltipContent>
    </Tooltip>
  );
}

/**
 * Not `getByRole('tooltip')`: Radix puts that role on a visually-hidden
 * announcement node, so the role query finds an unstyled span and every
 * class assertion below would trivially pass. `data-slot` is what this
 * component sets on the node it styles.
 */
const contentNode = async () => {
  const node = await waitFor(() => {
    const found = document.querySelector('[data-slot="tooltip-content"]');
    expect(found).not.toBeNull();
    return found;
  });
  return node as HTMLElement;
};

describe('TooltipContent theming', () => {
  it('themes the content on the popover pair, not the inverting pair', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.hover(screen.getByText('Hover me'));

    const content = await contentNode();

    expect(content.className).toContain('bg-popover');
    expect(content.className).toContain('text-popover-foreground');

    expect(content.className).not.toContain('bg-foreground');
    expect(content.className).not.toContain('text-background');
  });

  it('themes the arrow with the content, so no diamond is left behind', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.hover(screen.getByText('Hover me'));
    const content = await contentNode();

    const arrow = content.querySelector('svg');
    expect(arrow).not.toBeNull();
    expect(arrow?.getAttribute('class')).toContain('fill-popover');
    expect(arrow?.getAttribute('class')).not.toContain('fill-foreground');
    expect(arrow?.getAttribute('class')).not.toContain('bg-foreground');
  });
});
