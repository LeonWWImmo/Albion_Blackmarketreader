import { Component, type ReactNode } from "react";
import { reload } from "../browserGuards";
import { reportCaughtError } from "../errorReporter";

/** resetKey: the page's path. A new path clears the error without remounting the page. */
type Props = { children: ReactNode; resetKey: string };
type State = { failed: boolean; resetKey: string };

/**
 * Without this, a page that fails to render (most often: its code could not be downloaded, even
 * after the stale-build reload) leaves the visitor on an empty dark screen. This says what happened
 * and offers a way out. Navigating to another page clears it, while moving between pages that share
 * one component (/prices/a -> /prices/b) keeps that component and its state.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: unknown) {
    reportCaughtError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // the page is reloading onto the new build (browserGuards): no need to show an error first
    if (reload.pending) return null;
    return (
      <main role="alert" style={{ minHeight: "100vh", display: "grid", placeContent: "center", gap: 16, padding: 24, textAlign: "center", color: "var(--t-ink)", background: "var(--t-ground)", font: "17px/1.5 var(--t-font)" }}>
        <h1 style={{ margin: 0, fontSize: 40, letterSpacing: "-0.04em", lineHeight: 1.05 }}>This page could not load</h1>
        <p style={{ margin: 0, color: "var(--t-soft)" }}>Usually a weak connection. Reloading fixes it.</p>
        <p style={{ margin: 0, display: "flex", gap: 12, justifyContent: "center" }}>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: "13px 24px", borderRadius: 11, border: 0, background: "var(--t-ink)", color: "var(--t-on)", font: "650 17px/1 var(--t-font)", cursor: "pointer" }}>
            Reload
          </button>
          <a href="/" style={{ padding: "13px 24px", color: "var(--t-ink)" }}>
            Home
          </a>
        </p>
      </main>
    );
  }
}
