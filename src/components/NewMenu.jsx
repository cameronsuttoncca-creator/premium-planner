// The "+ New" menu (Step 83): one place to add anything. On a computer it drops down under the
// sidebar's New button; on a phone the same list slides up from the bottom of the screen.
// Picking an item opens that page with its add form already open (a task opens where you are).
// On a computer it is a compact list with a one-key shortcut beside each kind: with the menu
// open, pressing the key picks it (and "N" anywhere opens the menu).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBack } from "../hooks/useBack";
import { useNarrowScreen } from "../hooks/useNarrowScreen";
import { NEW_GROUPS, NEW_KINDS } from "./newKinds";

export function NewMenu({ onPick, onClose }) {
  useBack(true, onClose);
  const ref = useRef(null);
  const narrow = useNarrowScreen();
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") return onClose();
      // A kind's own letter picks it (computer only, where the letters are shown).
      if (narrow || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.length !== 1) return;
      const item = NEW_KINDS.find((i) => i.shortcut === e.key.toUpperCase());
      if (!item) return;
      e.preventDefault();
      onPick(item.kind);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, onPick, narrow]);
  // Computer: the menu opens right under the sidebar's New button, wherever that sits.
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    const button = narrow ? null : document.querySelector(".sidenav .nav-new");
    const box = button?.getBoundingClientRect();
    const side = button?.closest(".sidenav")?.getBoundingClientRect();
    setPlace(box && box.width ? { top: box.bottom + 6, left: Math.min(box.left, (side?.left ?? 0) + 12), right: "auto" } : null);
  }, [narrow]);
  // The groups are named like the menu beside them: Wealth in the sidebar, Money on the phone.
  const heading = (g) => (narrow ? (g.phoneTitle ?? g.title) : g.title);
  // Up and down arrows move between the choices.
  const move = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...ref.current.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    items[
      (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length
    ]?.focus();
  };
  return (
    <>
      <div className="new-menu-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className="new-menu"
        role="menu"
        aria-label="Add new"
        ref={ref}
        onKeyDown={move}
        data-testid="new-menu"
        style={place ?? undefined}
      >
        <span className="new-menu-grab" aria-hidden="true" />
        <p className="new-menu-title">Add new</p>
        {NEW_GROUPS.map((g) => (
          <div
            key={g.title}
            className="new-menu-group"
            role="group"
            aria-label={heading(g)}
          >
            <p className="new-menu-heading">{heading(g)}</p>
            {g.items.map((item) => {
              const { kind, label, hint, Icon, shortcut, wideOnly } = item;
              if (wideOnly && narrow) return null;
              return (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  className="new-menu-item"
                  onClick={() => onPick(kind)}
                  aria-keyshortcuts={narrow ? undefined : shortcut}
                >
                  <span className="new-menu-icon" aria-hidden="true">
                    <Icon size={17} />
                  </span>
                  <span className="new-menu-text">
                    <b>{label}</b>
                    <span>{hint}</span>
                  </span>
                  {!narrow && (
                    <kbd className="gl-key" aria-hidden="true">
                      {shortcut}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {!narrow && (
          <p className="gl-new-foot">
            Press <kbd className="gl-key">N</kbd> anywhere, then a letter. <kbd className="gl-key">esc</kbd> closes.
          </p>
        )}
      </div>
    </>
  );
}
