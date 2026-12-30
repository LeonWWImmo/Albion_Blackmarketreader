import { useState, type ReactNode } from "react";
import { PHONE_QUERY, useMediaQuery } from "@shared/hooks/useMediaQuery";
import "./moreFilters.css";

/** The settings most players set once: behind a word at the end of the line, with a dot when one is not as usual. On
    phones the filters have a sheet of their own (ResponsiveFilters), so there everything is in it. */
export function MoreFilters({ children, changed }: { children: ReactNode; changed: boolean }) {
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  if (phone) return <>{children}</>;
  return (
    <>
      <button type="button" className="more-filters" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Fewer filters" : "More filters"}
        {changed && !open ? <i aria-label="changed" /> : null}
      </button>
      {open ? <div className="more-filters-row">{children}</div> : null}
    </>
  );
}
