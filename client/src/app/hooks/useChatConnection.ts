import { useEffect } from 'react';
import { SessionRecovery, chatSocket } from '@entities/chat/model/socket';
import {
  addMessage,
  clearChat,
  historyReceived,
  setOnline,
  setChatConnection,
  historyFailed,
  chatSendFailed,
} from '@entities/chat/model/chatListSlice';
import authService from '@entities/session/api/authService';
import { getAuthErrorInfo } from '@entities/session/api/authErrors';
import { UserStatus } from '@entities/session/model/authModel';
import { clearAuth, setSession } from '@entities/session/model/authSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';

export function useChatConnection(): void {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const userId = user.status === UserStatus.Logged ? user.id : null;

  useEffect(() => {
    if (userId === null) {
      chatSocket.disconnect();
      dispatch(clearChat());
      return undefined;
    }
    chatSocket.setSessionRecovery(async () => {
      try {
        dispatch(setSession(await authService.checkAuth()));
        return SessionRecovery.Ok;
      } catch (error) {
        if (getAuthErrorInfo(error).status === 401) {
          dispatch(clearAuth());
          return SessionRecovery.Unauthorized;
        }
        return SessionRecovery.Unavailable;
      }
    });
    chatSocket.connect(
      (action) => {
        switch (action.type) {
          case 'CHAT_ERROR':
            if (action.requestId !== undefined) {
              dispatch(
                historyFailed({ receiverId: action.receiverId, requestId: action.requestId }),
              );
            } else {
              dispatch(chatSendFailed({
                ownerId: userId,
                receiverId: action.receiverId,
                code: action.code,
              }));
            }
            break;
          case 'SET_USERS':
            dispatch(setOnline(action.payload));
            break;
          case 'HISTORY_PAGE':
            dispatch(historyReceived(action));
            break;
          case 'ADD_MESSAGE':
          case 'NEW_MESSAGE':
            dispatch(
              addMessage({
                ownerId: userId,
                message: action.payload,
              }),
            );
            break;
          default:
            break;
        }
      },
      (connected) => dispatch(setChatConnection(connected)),
    );
    return () => {
      chatSocket.setSessionRecovery(null);
      chatSocket.disconnect();
    };
  }, [dispatch, userId]);
}
