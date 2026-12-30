// A question with yes and no, in place of the browser's own window.confirm.
import { createRoot } from "react-dom/client";
import { useEffect, useRef } from "react";
import "./dialogs.css";

type Question = { title: string; text?: string; yes: string };

function Ask({ title, text, yes, onAnswer }: Question & { onAnswer: (yes: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} className="ask" aria-labelledby="ask-title" onCancel={() => onAnswer(false)} onClick={(event) => event.target === event.currentTarget && onAnswer(false)}>
      <h3 id="ask-title">{title}</h3>
      {text ? <p>{text}</p> : null}
      <div>
        <button type="button" autoFocus onClick={() => onAnswer(false)}>Cancel</button>
        <button type="button" className="is-yes" onClick={() => onAnswer(true)}>{yes}</button>
      </div>
    </dialog>
  );
}

/** Asks and waits for the answer: `if (!(await confirmed({ ... }))) return;` */
export function confirmed(question: Question): Promise<boolean> {
  const before = document.activeElement as HTMLElement | null;
  const place = document.body.appendChild(document.createElement("div"));
  const root = createRoot(place);
  return new Promise((resolve) => {
    root.render(
      <Ask
        {...question}
        onAnswer={(yes) => {
          resolve(yes);
          root.unmount();
          place.remove();
          before?.focus({ preventScroll: true });
        }}
      />
    );
  });
}
