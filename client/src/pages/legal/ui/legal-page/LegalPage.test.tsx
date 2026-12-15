import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import ConsentPage from '../consent-page/ConsentPage';
import PrivacyPage from '../privacy-page/PrivacyPage';
import TermsPage from '../terms-page/TermsPage';

function renderPage(page: JSX.Element): void {
  render(<MemoryRouter>{page}</MemoryRouter>);
}

describe('legal pages', () => {
  it.each([
    ['Политика обработки персональных данных', <PrivacyPage key="privacy" />],
    ['Пользовательское соглашение', <TermsPage key="terms" />],
    ['Согласие на обработку персональных данных', <ConsentPage key="consent" />],
  ])('renders %s with its effective date and section headings', (title, page) => {
    renderPage(page);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText('Действует с 15 декабря 2026 г.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(3);
    expect(screen.getAllByRole('link', { name: /@/ })[0]).toHaveAttribute(
      'href',
      expect.stringMatching(/^mailto:/),
    );
  });

  it('links the privacy policy to the consent and the terms', () => {
    renderPage(<PrivacyPage />);
    expect(
      screen.getByRole('link', { name: 'согласия на обработку персональных данных' }),
    ).toHaveAttribute('href', '/consent');
    expect(screen.getByRole('link', { name: 'пользовательского соглашения' })).toHaveAttribute(
      'href',
      '/terms',
    );
  });
});
