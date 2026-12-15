import React, { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../chat-thread/ChatThread';
import styles from './ChatAnnouncement.module.scss';

interface ChatAnnouncementProps {
  name: string;
  messages: ChatMessage[];
  loading?: boolean;
  lastPageId?: string | null;
}

// Owns the live-region text so that announcing a message re-renders only this element,
// not the whole thread.
export function ChatAnnouncement({
  name,
  messages,
  loading,
  lastPageId,
}: ChatAnnouncementProps): JSX.Element {
  const [announcement, setAnnouncement] = useState('');
  const seenIds = useRef<Set<string> | null>(null);
  const wasLoading = useRef(loading);
  const previousPage = useRef(lastPageId);

  useEffect(() => {
    const previous = seenIds.current;
    if (previous && !loading && !wasLoading.current && previousPage.current === lastPageId) {
      const incoming = messages.filter(
        (message) => message.from === 'them' && !previous.has(message.id),
      );
      setAnnouncement(incoming.map((message) => `${name}: ${message.text}`).join(' '));
    } else {
      setAnnouncement('');
    }
    seenIds.current = new Set(messages.map((message) => message.id));
    wasLoading.current = loading;
    previousPage.current = lastPageId;
  }, [messages, name, loading, lastPageId]);

  return (
    <span className={styles.chat_announcement} role="status" aria-atomic="true">
      {announcement}
    </span>
  );
}
