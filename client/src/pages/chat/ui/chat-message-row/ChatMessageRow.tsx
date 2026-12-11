import React, { memo } from 'react';
import styles from './ChatMessageRow.module.scss';

interface ChatMessageRowProps {
  id: string;
  text: string;
  mine: boolean;
}

function ChatMessageRowView({ id, text, mine }: ChatMessageRowProps): JSX.Element {
  return (
    <p
      className={mine ? styles.chat_message_row_mine : styles.chat_message_row}
      data-message-id={id}
    >
      {text}
    </p>
  );
}

// A new message renders only its own row; the rest of the history keeps its props.
export const ChatMessageRow = memo(ChatMessageRowView);
