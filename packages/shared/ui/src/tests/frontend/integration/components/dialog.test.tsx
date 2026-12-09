import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../../index';

describe('DialogContent sizing', () => {
  it('pins the content column to a zero minimum', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Upload documents</DialogTitle>
          <DialogDescription>Files land in one data source.</DialogDescription>
        </DialogContent>
      </Dialog>,
    );

    const content = document.querySelector('[data-slot="dialog-content"]');

    expect(content).not.toBeNull();
    expect(content?.className).toContain('grid-cols-[minmax(0,1fr)]');
  });
});
