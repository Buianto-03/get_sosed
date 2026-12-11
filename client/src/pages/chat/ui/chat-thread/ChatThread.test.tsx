import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { ChatThread, type ChatMessage } from './ChatThread';

const composer = vi.hoisted(() => ({ renders: 0 }));

// A plain stub renders whenever the thread body does, so it counts thread renders.
vi.mock('@features/send-message/ui/message-composer/MessageComposer', () => ({
  MessageComposer: () => {
    composer.renders += 1;
    return null;
  },
}));

const history: ChatMessage[] = [{ id: '1', from: 'them', text: 'Старая история' }];

it('renders the thread once for an incoming message while still announcing it', () => {
  const send = vi.fn();
  const thread = (messages: ChatMessage[]): JSX.Element => (
    <ChatThread conversationId="2" name="Сосед" messages={messages} onSendMessage={send} />
  );
  const { rerender } = render(thread(history), { wrapper: MemoryRouter });
  composer.renders = 0;

  rerender(thread([...history, { id: '2', from: 'them', text: 'Новое сообщение' }]));

  expect(screen.getByRole('status')).toHaveTextContent('Сосед: Новое сообщение');
  expect(composer.renders).toBe(1);
});
