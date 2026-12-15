import React from 'react';
import { matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RoutePattern } from '@shared/config/routes';
import ProtectedRoute from './ProtectedRoute';
import { appRouteObjects } from './router';

function matchedLeaf(pathname: string): string | undefined {
  const matches = matchRoutes(appRouteObjects, pathname);
  return matches?.[matches.length - 1]?.route.path;
}

describe('application routes', () => {
  it('matches the static listing-create route before the dynamic listing detail route', () => {
    expect(matchedLeaf(RoutePattern.ListingCreate)).toBe(RoutePattern.ListingCreate);
    expect(matchedLeaf('/listings/42')).toBe('/listings/:listingId');
    expect(matchedLeaf('/listings/42/edit')).toBe('/listings/:listingId/edit');
  });

  it('protects the listing edit route for signed-in users', () => {
    const matches = matchRoutes(appRouteObjects, '/listings/42/edit');
    const leaf = matches?.[matches.length - 1]?.route;
    expect(React.isValidElement(leaf?.element) && leaf.element.type).toBe(ProtectedRoute);
  });

  it('uses the canonical paths for migrated screens', () => {
    expect(matchedLeaf('/about')).toBe(RoutePattern.About);
    expect(matchedLeaf('/listings')).toBe(RoutePattern.Listings);
    expect(matchedLeaf('/profile')).toBe(RoutePattern.Profile);
    expect(matchedLeaf('/profile/edit')).toBe(RoutePattern.ProfileEdit);
    expect(matchedLeaf('/messages')).toBe(RoutePattern.Messages);
    expect(matchedLeaf('/messages/7')).toBe('/messages/:receiverId');
    expect(matchedLeaf('/sign-in')).toBe(RoutePattern.SignIn);
    expect(matchedLeaf('/sign-up')).toBe(RoutePattern.SignUp);
  });

  it('registers the legal pages and the root error element', () => {
    expect(matchedLeaf('/privacy')).toBe(RoutePattern.Privacy);
    expect(matchedLeaf('/terms')).toBe(RoutePattern.Terms);
    expect(matchedLeaf('/consent')).toBe(RoutePattern.Consent);
    expect(appRouteObjects[0].errorElement).toBeTruthy();
  });

  it('registers the email and password recovery pages', () => {
    expect(matchedLeaf('/verify-email')).toBe(RoutePattern.VerifyEmail);
    expect(matchedLeaf('/forgot-password')).toBe(RoutePattern.ForgotPassword);
    expect(matchedLeaf('/reset-password')).toBe(RoutePattern.ResetPassword);
  });

  it.each([
    '/home',
    '/listing/42',
    '/post',
    '/account',
    '/chat/7',
    '/signin',
    '/signup',
    '/arbitrary-path',
  ])('does not alias an old or unknown address: %s', (path) => {
    expect(matchedLeaf(path)).toBe('*');
  });
});
