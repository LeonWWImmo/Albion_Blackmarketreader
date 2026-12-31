import "./errorReporting";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { guardForeignDomChanges, reloadOnStaleBuild } from "./shared/browserGuards";
import { countVisit } from "./shared/region/regionStats";
import { App, loadPage } from "./App";

reloadOnStaleBuild();
guardForeignDomChanges();
countVisit();

const root = document.getElementById("root")!;
const start = () =>
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
        <Analytics />
        <SpeedInsights />
      </BrowserRouter>
    </React.StrictMode>
  );
// with the page's code, which its HTML asked for already: nothing empty shows before it, and the homepage's
// title and map (home/first.html) stay until the page itself is here
void loadPage(location.pathname).then(start);
