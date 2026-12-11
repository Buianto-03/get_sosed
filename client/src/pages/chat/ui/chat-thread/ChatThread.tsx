import React, { memo, useCallback, useRef } from 'react';
import { MessageComposer } from '@features/send-message/ui/message-composer/MessageComposer';
import { ListingContextCard } from '@entities/listing/ui/listing-context-card/ListingContextCard';
import { Alert, AlertVariant } from '@shared/ui/feedback/Alert';
import { Avatar } from '@shared/ui/avatar/Avatar';
import { Button, ButtonVariant } from '@shared/ui/button/Button';
import { Spinner } from '@shared/ui/feedback/Spinner';
import { ChatAnnouncement } from '../chat-announcement/ChatAnnouncement';
import { ChatListButton } from '../chat-list-button/ChatListButton';
import { ChatMessageRow } from '../chat-message-row/ChatMessageRow';
import { MessageViewport } from '../message-viewport/MessageViewport';
import styles from './ChatThread.module.scss';

export interface ChatMessage {
  id: string;
  from: 'me' | 'them';
  text: string;
}

export interface ChatListingContext {
  id: string;
  title: string;
  price: number | null;
  imageUrl?: string;
}

interface ChatThreadProps {
  conversationId: string;
  name: string;
  avatarUrl?: string;
  listing?: ChatListingContext;
  messages: ChatMessage[];
  loading?: boolean;
  error?: string | null;
  awaitingConnection?: boolean;
  sendFailed?: boolean;
  sendFailureMessage?: string;
  hasOlder?: boolean;
  olderDisabled?: boolean;
  lastPageId?: string | null;
  lastOlderPageId?: string | null;
  onLoadOlder?: () => void;
  onRetry?: () => void;
  onOpenListing?: (id: string) => void;
  onSendMessage: (conversationId: string, message: string) => boolean;
}

function ChatThreadView({
  conversationId,
  name,
  avatarUrl,
  listing,
  messages,
  loading,
  error,
  awaitingConnection,
  sendFailed,
  sendFailureMessage,
  hasOlder,
  olderDisabled,
  lastPageId,
  lastOlderPageId,
  onLoadOlder,
  onRetry,
  onOpenListing,
  onSendMessage,
}: ChatThreadProps): JSX.Element {
  const viewport = useRef<MessageViewport>(null);

  const sendToConversation = useCallback(
    (id: string, message: string): boolean => {
      const sent = onSendMessage(id, message);
      if (sent) {
        viewport.current?.followEnd();
      }
      return sent;
    },
    [onSendMessage],
  );

  return (
    <>
      <ChatAnnouncement
        name={name}
        messages={messages}
        loading={loading}
        lastPageId={lastPageId}
      />
      <header className={styles.thread__header}>
        <ChatListButton className={styles.thread__back} withIcon />
        <Avatar name={name} src={avatarUrl} />
        <strong title={name}>{name}</strong>
      </header>
      {listing && (
        <ListingContextCard
          title={listing.title}
          price={listing.price}
          imageUrl={listing.imageUrl}
          onOpen={() => onOpenListing?.(listing.id)}
        />
      )}
      {awaitingConnection && <Alert>Ожидаем подключения к чату…</Alert>}
      {!awaitingConnection && loading && <Spinner label="Загрузка переписки" />}
      {sendFailed && (
        <Alert variant={AlertVariant.Error}>
          {sendFailureMessage ?? 'Не удалось отправить сообщение.'}
        </Alert>
      )}
      {error && (
        <>
          <Alert variant={AlertVariant.Error}>{error}</Alert>
          <Button onClick={onRetry}>Повторить загрузку переписки</Button>
        </>
      )}
      <MessageViewport ref={viewport} lastOlderPageId={lastOlderPageId}>
        {hasOlder && (
          <Button
            variant={ButtonVariant.Text}
            aria-disabled={olderDisabled}
            onClick={olderDisabled ? undefined : onLoadOlder}
          >
            Загрузить предыдущие сообщения
          </Button>
        )}
        {messages.map((message) => (
          <ChatMessageRow
            key={message.id}
            id={message.id}
            text={message.text}
            mine={message.from === 'me'}
          />
        ))}
      </MessageViewport>
      <MessageComposer
        conversationId={conversationId}
        loading={loading}
        onSendMessage={sendToConversation}
      />
    </>
  );
}

export const ChatThread = memo(ChatThreadView);
