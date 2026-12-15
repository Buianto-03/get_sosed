import React from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { ErrorPage } from '@pages/error/ui/error-page/ErrorPage';
import { NotFoundPage } from '@pages/not-found/ui/not-found-page/NotFoundPage';
import { RoutePattern, routes } from '@shared/config/routes';
import AppLayout from '../layouts/app-layout/AppLayout';
import ProtectedRoute from './ProtectedRoute';

const AboutPage = React.lazy(() => import('@pages/about/ui/about-page/AboutPage'));
const ProfileEditRoute = React.lazy(
  () => import('@pages/profile/ui/profile-edit-route/ProfileEditRoute'),
);
const ProfileRoute = React.lazy(() => import('@pages/profile/ui/profile-route/ProfileRoute'));
const SignInPage = React.lazy(() => import('@pages/sign-in/ui/sign-in-route/SignInRoute'));
const SignUpPage = React.lazy(() => import('@pages/sign-up/ui/sign-up-route/SignUpRoute'));
const SearchRoute = React.lazy(() => import('@pages/search/ui/search-route/SearchRoute'));
const ListingRoute = React.lazy(
  () => import('@pages/listing-details/ui/listing-route/ListingRoute'),
);
const MessagesRoute = React.lazy(() => import('@pages/chat/ui/messages-route/MessagesRoute'));
const ListingCreateRoute = React.lazy(
  () => import('@pages/listing-create/ui/listing-create-route/ListingCreateRoute'),
);
const ListingEditRoute = React.lazy(
  () => import('@pages/listing-edit/ui/listing-edit-route/ListingEditRoute'),
);
const PrivacyPage = React.lazy(() => import('@pages/legal/ui/privacy-page/PrivacyPage'));
const TermsPage = React.lazy(() => import('@pages/legal/ui/terms-page/TermsPage'));
const ConsentPage = React.lazy(() => import('@pages/legal/ui/consent-page/ConsentPage'));
const VerifyEmailPage = React.lazy(
  () => import('@pages/verify-email/ui/verify-email-route/VerifyEmailRoute'),
);
const ForgotPasswordPage = React.lazy(
  () => import('@pages/forgot-password/ui/forgot-password-route/ForgotPasswordRoute'),
);
const ResetPasswordPage = React.lazy(
  () => import('@pages/reset-password/ui/reset-password-route/ResetPasswordRoute'),
);
const WelcomePage = React.lazy(() => import('@pages/welcome/ui/home-route/HomeRoute'));

export const appRouteObjects: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <ErrorPage />,
    children: [
      {
        index: true,
        element: <WelcomePage />,
      },
      {
        path: RoutePattern.About,
        element: <AboutPage />,
      },
      {
        path: RoutePattern.Profile,
        element: (
          <ProtectedRoute access="logged" redirect={routes.signIn}>
            <ProfileRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.ProfileEdit,
        element: (
          <ProtectedRoute access="logged">
            <ProfileEditRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.Messages,
        element: (
          <ProtectedRoute access="logged">
            <MessagesRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: '/messages/:receiverId',
        element: (
          <ProtectedRoute access="logged" redirect={routes.signIn}>
            <MessagesRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.SignIn,
        element: (
          <ProtectedRoute access="guest">
            <SignInPage />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.SignUp,
        element: (
          <ProtectedRoute access="guest">
            <SignUpPage />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.Listings,
        element: <SearchRoute />,
      },
      {
        path: RoutePattern.ListingCreate,
        element: (
          <ProtectedRoute access="logged" redirect={routes.signIn}>
            <ListingCreateRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: '/listings/:listingId',
        element: <ListingRoute />,
      },
      {
        path: '/listings/:listingId/edit',
        element: (
          <ProtectedRoute access="logged" redirect={routes.signIn}>
            <ListingEditRoute />
          </ProtectedRoute>
        ),
      },
      {
        path: RoutePattern.Privacy,
        element: <PrivacyPage />,
      },
      {
        path: RoutePattern.Terms,
        element: <TermsPage />,
      },
      {
        path: RoutePattern.Consent,
        element: <ConsentPage />,
      },
      {
        path: RoutePattern.VerifyEmail,
        element: <VerifyEmailPage />,
      },
      {
        path: RoutePattern.ForgotPassword,
        element: <ForgotPasswordPage />,
      },
      {
        path: RoutePattern.ResetPassword,
        element: <ResetPasswordPage />,
      },
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
];

const router = createBrowserRouter(appRouteObjects);

export default router;
