import { useCallback, useRef, useState } from 'react';
import { useAppDispatch } from '@app/store/hooks';
import authService from '../api/authService';
import { getAuthErrorInfo, isTooManyRequests } from '../api/authErrors';
import { ResendStatus } from './authModel';
import { refreshSessionThunk } from './authThunk';

export function useResendVerification(): {
  status: ResendStatus;
  resend: () => Promise<void>;
} {
  const dispatch = useAppDispatch();
  const [status, setStatus] = useState(ResendStatus.Idle);
  const inFlight = useRef(false);

  const resend = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setStatus(ResendStatus.Pending);
    try {
      await authService.resendVerification();
      setStatus(ResendStatus.Sent);
    } catch (error) {
      const info = getAuthErrorInfo(error);
      if (isTooManyRequests(info)) {
        setStatus(ResendStatus.RateLimited);
      } else if (info.status === 409 || info.code === 'EMAIL_ALREADY_VERIFIED') {
        setStatus(ResendStatus.AlreadyVerified);
        void dispatch(refreshSessionThunk());
      } else {
        setStatus(ResendStatus.Error);
      }
    } finally {
      inFlight.current = false;
    }
  }, [dispatch]);

  return { status, resend };
}
