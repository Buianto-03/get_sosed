import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ListingContactCard } from './ListingContactCard';

const contact = { price: 25000, author: 'Анна' };
function card(saveHidden?: boolean): JSX.Element {
  return (
    <ListingContactCard
      contact={contact}
      saved={false}
      contactDisabled={false}
      saveHidden={saveHidden}
      onContact={() => {}}
      onSavedChange={() => {}}
    />
  );
}

describe('ListingContactCard', () => {
  it('shows the favourite button by default', () => {
    render(card());
    expect(screen.getByRole('button', { name: 'В избранное' })).toBeInTheDocument();
  });

  it('hides the favourite button for own or archived listings', () => {
    render(card(true));
    expect(screen.queryByRole('button', { name: /В избранн/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Написать автору' })).toBeInTheDocument();
  });
});
