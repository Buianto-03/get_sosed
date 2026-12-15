import React, { useLayoutEffect, useRef, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { Drawer } from './Drawer';
import { Menu } from './Menu';

interface ModalHarnessProps {
  onClose: () => void;
}

function ModalHarness({ onClose }: ModalHarnessProps): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Открыть</button>
      <Modal open={open} onClose={() => { onClose(); setOpen(false); }} title="Заголовок">
        <button type="button">Действие</button>
      </Modal>
    </>
  );
}

// Closing removes the opener, and the page moves focus to its heading in the same commit.
function RemovingHarness(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const heading = headingRef.current;
    if (removed && heading) {
      // Browsers ignore focus() inside an inert subtree; jsdom does not, so check it here.
      const inert = Array.from(document.body.children).some(
        (element) => element instanceof HTMLElement && element.inert && element.contains(heading),
      );
      if (!inert) {
        heading.focus();
      }
    }
  }, [removed]);
  return (
    <main>
      <h1>Страница</h1>
      <h2 ref={headingRef} tabIndex={-1}>Раздел</h2>
      {!removed && (
        <button type="button" onClick={() => setOpen(true)}>Удалить</button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Подтверждение">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setRemoved(true);
          }}
        >
          Подтвердить
        </button>
      </Modal>
    </main>
  );
}

describe('overlay components', () => {
  it('keeps the focus the page moved while the dialog closed', () => {
    render(<RemovingHarness />);
    const opener = screen.getByRole('button', { name: 'Удалить' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
    expect(screen.getByRole('heading', { name: 'Раздел' })).toHaveFocus();
  });

  it('still returns focus to the opener after Escape', () => {
    render(<RemovingHarness />);
    const opener = screen.getByRole('button', { name: 'Удалить' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(opener).toHaveFocus();
  });

  it('does not reset dialog focus when its callback or content changes', () => {
    const { rerender, unmount } = render(
      <Modal open onClose={() => undefined} title="Фото 1"><button type="button">Следующее</button></Modal>,
    );
    const action = screen.getByRole('button', { name: 'Следующее' });
    action.focus();
    rerender(<Modal open onClose={() => undefined} title="Фото 2"><button type="button">Следующее</button></Modal>);
    expect(action).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('makes the background inert and uses the page heading when the opener is removed', () => {
    const { rerender } = render(<><main><h1>Жильё</h1><button type="button">Открыть фото</button></main><Modal open={false} onClose={() => undefined} title="Фото">Снимок</Modal></>);
    screen.getByRole('button').focus();
    rerender(<><main><h1>Жильё</h1></main><Modal open onClose={() => undefined} title="Фото">Снимок</Modal></>);
    expect(screen.getByRole('main').parentElement?.inert).toBe(true);
    rerender(<><main><h1>Жильё</h1></main><Modal open={false} onClose={() => undefined} title="Фото">Снимок</Modal></>);
    expect(screen.getByRole('heading', { name: 'Жильё' })).toHaveFocus();
    expect(screen.getByRole('main').parentElement?.inert).toBeFalsy();
  });

  it('closes a menu on Tab and allows native traversal from its trigger', () => {
    render(<Menu label="Меню" trigger="Меню" items={[{ label: 'Профиль', onSelect: vi.fn() }]} />);
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Меню' })).toHaveFocus();
  });

  it('closes modal on Escape, locks scroll, and restores focus', () => {
    const onClose = vi.fn();
    render(<ModalHarness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Открыть' });
    opener.focus();
    fireEvent.click(opener);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('dialog', { name: 'Заголовок' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Открыть' })).toHaveFocus();
  });

  it('closes a drawer when the backdrop is clicked', () => {
    const onClose = vi.fn();
    render(
      <div id="content-frame">
        <Drawer open onClose={onClose} title="Фильтры">
          <button type="button">Действие</button>
        </Drawer>
      </div>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Фильтры' });
    const backdrop = dialog.parentElement as HTMLElement;
    expect(backdrop.parentElement).toBe(document.body);
    expect(dialog).not.toHaveAttribute('style');

    const closeButton = screen.getByRole('button', { name: 'Закрыть' });
    const actionButton = screen.getByRole('button', { name: 'Действие' });
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(actionButton).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('moves through menu items and restores focus after selection', () => {
    const onSelect = vi.fn();
    render(
      <Menu
        label="Действия"
        trigger="Открыть меню"
        items={[
          { label: 'Изменить', onSelect },
          { label: 'Удалить', onSelect, disabled: true },
          { label: 'Скрыть', onSelect },
        ]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Действия' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Скрыть' })).toHaveFocus();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Скрыть' }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

it('focuses the element marked data-autofocus instead of the close button', () => {
  render(
    <Modal open onClose={() => {}} title="Удалить?">
      <button type="button">Удалить</button>
      <button type="button" data-autofocus>
        Отмена
      </button>
    </Modal>,
  );
  expect(screen.getByRole('button', { name: 'Отмена' })).toHaveFocus();
});
