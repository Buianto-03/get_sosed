import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { expect, it } from 'vitest';
import { ListingStatus } from '@entities/listing/model';
import { ListingManager } from '../../listing-manager';
import { ListingManageActions } from './ListingManageActions';

it('focuses the safe "Отмена" action when the delete dialog opens', () => {
  const store = configureStore({ reducer: (state: object = {}) => state });
  render(
    <Provider store={store}>
      <MemoryRouter>
        <ListingManageActions
          listing={{ id: 7, title: 'Комната', status: ListingStatus.Active }}
          manager={ListingManager.Owner}
        />
      </MemoryRouter>
    </Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
  expect(screen.getByRole('dialog', { name: 'Удалить объявление?' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Отмена' })).toHaveFocus();
});
