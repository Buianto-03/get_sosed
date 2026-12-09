import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PrivacyPage from '../privacy-page/PrivacyPage';
import TermsPage from '../terms-page/TermsPage';

describe('legal pages', () => {
  it('renders the privacy page with the owner placeholder', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { name: 'Политика конфиденциальности' })).toBeInTheDocument();
    expect(screen.getByText('Текст будет предоставлен владельцем сервиса.')).toBeInTheDocument();
  });

  it('renders the terms page and hides the email line when unset', () => {
    render(<TermsPage />);
    expect(screen.getByRole('heading', { name: 'Пользовательское соглашение' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /@/ })).not.toBeInTheDocument();
  });
});
