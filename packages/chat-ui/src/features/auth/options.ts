export interface AuthOptions {
  emailCode: boolean;
  google: boolean;
  registration: boolean;
  password: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  fresh: boolean;
}
export const authResultMessages: Record<string, string> = {
  success: 'You’re signed in.',
  verified: 'Identity verified. You can update your account now.',
  existing_account:
    'An account already uses this email. Sign in with your existing method, then connect Google in Security settings.',
  expired: 'That sign-in request expired. Please try again.',
  cancelled: 'Sign-in was cancelled.',
  failed: 'Sign-in could not be completed. Please try again.',
};
