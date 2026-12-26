'use client';

import type { ReactNode } from 'react';
import { Chevron } from '@/components/ui/fold';
import type { Tap } from '@/lib/coordination-api';
import { ActionButton } from './action-button';
import { ROW_CLASS } from './row-class';

export type RowSpec =
  | {
      kind: 'open';
      id: string;
      label: string;
      urgent?: boolean;
      /** The row's content, shown under it while open. */
      content: ReactNode;
    }
  | {
      /** A row that does something on tap and opens nothing (a "go to" row). */
      kind: 'go';
      id: string;
      label: string;
      urgent?: boolean;
      onGo: () => void;
    }
  | {
      /** A one-tap write. */
      kind: 'act';
      id: string;
      label: string;
      onAct: (tap: Tap) => Promise<void>;
      disabled?: boolean;
      hint?: string;
      /** Shows "Sent: <label> · just now" while true (the parent clears it). */
      sent?: boolean;
      onDone?: () => void;
      /** The write is urgent: a failure shows the guidance and "Try again". */
      urgent?: boolean;
    };

interface ActionRowsProps {
  rows: RowSpec[];
  /** The id of the open row (one at a time), or null. */
  open: string | null;
  onOpen: (id: string | null) => void;
  idPrefix: string;
}

/** A plain list of 48 px rows with hairlines. An open row gets a sand background. */
export function ActionRows({ rows, open, onOpen, idPrefix }: ActionRowsProps) {
  return (
    <ul className="flex flex-col border-b border-rule">
      {rows.map((row) => {
        const isOpen = row.kind === 'open' && open === row.id;
        const panelId = `${idPrefix}-${row.id}`;
        return (
          <li
            key={row.id}
            data-row={row.id}
            className={`border-t border-rule ${isOpen ? 'bg-sand' : ''}`}
          >
            {row.kind === 'open' && (
              <>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  className={`${ROW_CLASS} ${row.urgent ? 'text-coral-deep' : ''}`}
                  onClick={() => onOpen(isOpen ? null : row.id)}
                >
                  <span>{row.label}</span>
                  <Chevron open={isOpen} />
                </button>
                {isOpen && <div id={panelId}>{row.content}</div>}
              </>
            )}
            {row.kind === 'go' && (
              <button
                type="button"
                className={`${ROW_CLASS} ${row.urgent ? 'text-coral-deep' : ''}`}
                onClick={row.onGo}
              >
                <span>{row.label}</span>
                <Chevron open={false} />
              </button>
            )}
            {row.kind === 'act' && (
              <ActionButton
                asRow
                label={row.label}
                disabled={row.disabled}
                hint={row.hint}
                sent={row.sent}
                urgent={row.urgent}
                onDone={row.onDone}
                describedBy={row.hint ? `${panelId}-hint` : undefined}
                hintId={`${panelId}-hint`}
                onAct={row.onAct}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
