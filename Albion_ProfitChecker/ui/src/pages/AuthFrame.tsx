// The frame of the sign-in and account pages: what there is to do on the left, Albion's map on the right.
import type { ReactNode } from "react";
import { SiteBar } from "@shared/ui/SiteBar";
import "@shared/ui/siteShell.css";
import "./login.css";

export function AuthFrame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="site auth">
      <SiteBar right={null} />
      <main>
        <h1>{title}</h1>
        <p className="auth-lead">{text}</p>
        {children}
        <p className="auth-help"><a href="https://discord.gg/HF2Ctg73m5" target="_blank" rel="noreferrer">Need help? Ask on Discord</a></p>
      </main>
      <div className="auth-map" aria-hidden="true" />
    </div>
  );
}
