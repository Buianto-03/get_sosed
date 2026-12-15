const positiveId = (value: string | number, label: string): string => {
  const id = String(value);
  if (!/^[1-9]\d*$/.test(id)) {
    throw new Error(`${label} must be a positive integer`);
  }
  return encodeURIComponent(id);
};

export enum RoutePattern {
  Home = '/',
  Listings = '/listings',
  ListingCreate = '/listings/new',
  About = '/about',
  SignIn = '/sign-in',
  SignUp = '/sign-up',
  Profile = '/profile',
  ProfileEdit = '/profile/edit',
  Messages = '/messages',
  Privacy = '/privacy',
  Terms = '/terms',
  Consent = '/consent',
  VerifyEmail = '/verify-email',
  ForgotPassword = '/forgot-password',
  ResetPassword = '/reset-password',
}

export const routes = {
  home: RoutePattern.Home,
  listings: RoutePattern.Listings,
  listingDetails: (listingId: string | number): string =>
    `/listings/${positiveId(listingId, 'listingId')}`,
  listingEdit: (listingId: string | number): string =>
    `/listings/${positiveId(listingId, 'listingId')}/edit`,
  listingCreate: RoutePattern.ListingCreate,
  about: RoutePattern.About,
  signIn: RoutePattern.SignIn,
  signUp: RoutePattern.SignUp,
  profile: RoutePattern.Profile,
  profileEdit: RoutePattern.ProfileEdit,
  messages: RoutePattern.Messages,
  privacy: RoutePattern.Privacy,
  terms: RoutePattern.Terms,
  consent: RoutePattern.Consent,
  verifyEmail: RoutePattern.VerifyEmail,
  forgotPassword: RoutePattern.ForgotPassword,
  resetPassword: RoutePattern.ResetPassword,
  messageThread: (receiverId: string | number): string =>
    `/messages/${positiveId(receiverId, 'receiverId')}`,
} as const;
