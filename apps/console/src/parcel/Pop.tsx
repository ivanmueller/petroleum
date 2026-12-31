// Follows: docs/design/references/stripe/customer-record-page-in-sections.jpg
//
// docs/design/console/parcel-frame-overview-1798697908-3491.dc.html
// What opens at a figure or a chain icon (F-558-3): how it was worked out, or the notice's own words,
// with a button to the whole of it.

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { Icon } from '../frame/icons';
import type { NoticeWords, Step } from './overviewBoxes';

/** As on the board: the pointer passing over does not open it. */
const WAIT_MS = 150;
/** What is left between it and the edge of the screen. */
const EDGE = 32;

let quiet = false;
/** Gives the focus back to what opened a box, without opening its pop-up again. */
export function focusQuietly(element: HTMLElement | null) {
  quiet = true;
  element?.focus();
  quiet = false;
}

/**
 * Its button, and what stands under it while the pointer or the keyboard is on either. Escape shuts it.
 * A press is the button's own: it opens the box, on a phone too.
 */
export function Pop({
  label,
  button,
  children,
}: {
  label: string;
  /** `at` is the button the focus goes back to. */
  button: (at: RefObject<HTMLButtonElement | null>) => ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const at = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shut = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  // Near the right edge it stands further left, whole on the screen.
  useLayoutEffect(() => {
    const over = (pop.current?.getBoundingClientRect().right ?? 0) + EDGE - window.innerWidth;
    if (open && pop.current && over > 0) pop.current.style.translate = `-${String(over)}px 0`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Only this shuts: the map stays as large as it is.
      event.preventDefault();
      if (box.current?.contains(document.activeElement)) focusQuietly(at.current);
      shut();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open, shut]);
  return (
    <span
      ref={box}
      className="pop-at"
      onPointerEnter={(event) => {
        if (event.pointerType === 'touch') return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          setOpen(true);
        }, WAIT_MS);
      }}
      onPointerLeave={(event) => {
        // The keyboard is still on it.
        if (event.pointerType !== 'touch' && !box.current?.contains(document.activeElement)) shut();
      }}
      onFocus={() => {
        if (!quiet) setOpen(true);
      }}
      onBlur={(event) => {
        if (!box.current?.contains(event.relatedTarget)) shut();
      }}
      onClick={(event) => {
        // What was pressed opened a box over the page.
        if ((event.target as Element).closest('[data-opens]')) {
          focusQuietly(at.current);
          shut();
        }
      }}
    >
      {button(at)}
      {open && (
        <div ref={pop} role="group" aria-label={label} className="pop">
          {children}
        </div>
      )}
    </span>
  );
}

/** A few words beside a control while the pointer or the keyboard is on it. */
export function Tip({ words, children }: { words: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <span className="tip-at">
      {children(id)}
      <span id={id} role="tooltip" className="tip">
        {words}
      </span>
    </span>
  );
}

/** The page is not loaded: a stand-in until it is, and it says so (the owner, 2026-12-31). */
export function StandInPage({ children }: { children?: ReactNode }) {
  return (
    <>
      Page 00{children}
      <Tip words="Stand-in: the real page number is not loaded yet">
        {(id) => (
          <button
            type="button"
            className="stand-in"
            aria-label="Not the real page"
            aria-describedby={id}
          >
            <Icon d="M8 2.5 14.5 13.5h-13zM8 6.5v3.5M8 11.8h.01" size={14} />
          </button>
        )}
      </Tip>
    </>
  );
}

/** A figure's steps, the last of them the figure itself. */
export function StepsPop({
  title,
  under,
  steps,
  rounded,
  note,
  list,
  onOpen,
}: {
  title: string;
  under: string;
  steps: readonly Step[];
  rounded: string | null;
  note: string | null;
  list: readonly unknown[];
  onOpen: () => void;
}) {
  return (
    <>
      <p className="pop-title">{title}</p>
      <p className="pop-under">{under}</p>
      <dl className="pop-steps">
        {steps.map(({ name, value }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {note !== null && <p className="home-warning">{note}</p>}
      <div className="pop-foot">
        <span>{rounded}</span>
        <button type="button" className="button button-small" data-opens onClick={onOpen}>
          {list.length === 0 ? 'Open' : 'See every row'}
        </button>
      </div>
    </>
  );
}

/** The notice's words for one line of the page. */
export function NoticePop({
  title,
  contractNo,
  words: { paper, more, took },
  onOpen,
}: {
  title: string;
  contractNo: string;
  words: NoticeWords;
  onOpen: () => void;
}) {
  return (
    <>
      <p className="pop-title">{title}</p>
      <p className="pop-under">
        <StandInPage>, parcel {contractNo}</StandInPage>
      </p>
      <div className="pop-paper">
        {paper.map(({ plain, marked }, i) => (
          <p key={`${String(i)}:${marked ?? ''}`}>
            {plain !== null && <span>{plain}</span>}
            {marked !== null && <mark>{marked}</mark>}
          </p>
        ))}
        {more > 0 && <p>{`${String(more)} more in the notice`}</p>}
      </div>
      <div className="pop-foot">
        <span>{took}</span>
        <button type="button" className="button button-small" data-opens onClick={onOpen}>
          Open page 00
        </button>
      </div>
    </>
  );
}
