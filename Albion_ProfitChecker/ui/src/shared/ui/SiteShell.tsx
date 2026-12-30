// The frame of the pages beside the tools (Discord, guides): the tools' header and rail without a tool in it.
import type { ReactNode } from "react";
import { useFactionTheme } from "@shared/theme/useFactionTheme";
import { MobileNavBurger } from "./MobileNavBurger";
import { ToolTitle } from "./ToolTitle";
import "./siteShell.css";

export function SiteShell({ right, children }: { right?: ReactNode; children: ReactNode }) {
  useFactionTheme();
  return (
    <div className="site">
      <header className="bm-header">
        <MobileNavBurger />
        <div className="bm-header-row">
          <div className="bm-brand"><ToolTitle /></div>
          <div className="site-right">{right}</div>
        </div>
      </header>
      {children}
    </div>
  );
}
