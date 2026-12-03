import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FilterTag, FilterTags } from './filter-tag';
import { FloatingCard } from './floating-card';
import { StatusTag } from './status-tag';
import { Switch } from './switch';

// The building blocks of the map and home (F-425): what a keyboard and a screen reader get.

describe('Switch', () => {
  it('is a named switch that Space and Enter flip', async () => {
    const onChange = vi.fn();
    render(<Switch label="Wells" checked={false} onCheckedChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Wells' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    control.focus();
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenNthCalledWith(1, true);
    expect(onChange).toHaveBeenNthCalledWith(2, true);
  });

  it('turns off when on, and does nothing while disabled', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch label="Wells" checked onCheckedChange={onChange} />);
    await userEvent.click(screen.getByRole('switch', { name: 'Wells' }));
    expect(onChange).toHaveBeenCalledWith(false);
    onChange.mockClear();
    rerender(<Switch label="Wells" checked disabled onCheckedChange={onChange} />);
    await userEvent.click(screen.getByRole('switch', { name: 'Wells' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes its name from a visible label', () => {
    render(
      <>
        <span id="pipelines-name">Pipelines</span>
        <Switch labelledBy="pipelines-name" label="ignored" checked onCheckedChange={vi.fn()} />
      </>,
    );
    expect(screen.getByRole('switch', { name: 'Pipelines' })).toBeInTheDocument();
  });
});

describe('FilterTag', () => {
  it('reads as a sentence and is removed on its own', async () => {
    const onRemove = vi.fn();
    const onEdit = vi.fn();
    render(
      <FilterTags onClearAll={vi.fn()}>
        <FilterTag field="Status" value="Producing" onEdit={onEdit} onRemove={onRemove} />
        <FilterTag field="Operator" how="is any of" value="3 operators" onRemove={vi.fn()} />
      </FilterTags>,
    );
    expect(screen.getByRole('group', { name: 'Filters' })).toHaveTextContent(
      'StatusisProducingOperatoris any of3 operatorsClear all',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove filter: Status is Producing' }),
    );
    expect(onRemove).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Change Status is Producing' }));
    expect(onEdit).toHaveBeenCalledOnce();
    // Without onEdit the value is text, not a button.
    expect(screen.queryByRole('button', { name: /Change Operator/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Clear all' })).toBeInTheDocument();
  });
});

describe('StatusTag', () => {
  it('always shows the word, with a symbol', () => {
    const { container } = render(<StatusTag tone="success">Producing</StatusTag>);
    expect(screen.getByText('Producing')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('takes a symbol of its own, plain or in a tag', () => {
    render(
      <StatusTag look="plain" symbol={<svg data-testid="mark" aria-hidden="true" />}>
        Suspended
      </StatusTag>,
    );
    expect(screen.getByTestId('mark')).toBeInTheDocument();
    expect(screen.getByText('Suspended')).toBeInTheDocument();
  });
});

describe('FloatingCard', () => {
  it('is a region named by its title, closed by its button', async () => {
    const onClose = vi.fn();
    render(
      <FloatingCard title="Legend" onClose={onClose}>
        Wells by status
      </FloatingCard>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Legend' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Legend' })).toHaveTextContent('Wells by status');
    await userEvent.click(screen.getByRole('button', { name: 'Close Legend' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('has no header or close button when given neither', () => {
    render(<FloatingCard>Only content</FloatingCard>);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
