import { useEffect } from "react";
import { useSeo } from "../shared/seo/useSeo";
import { islandsVisible } from "../shared/islands/visible";
import { premiumVisible } from "../shared/premium/premium";
import { SiteBar, SiteFoot } from "@shared/ui/SiteBar";
import "@shared/ui/siteShell.css";
import "./legal.css";

/** in the order of the page */
const SECTIONS = [["impressum", "Impressum"], ["privacy", "Privacy Policy"], ["reader", "The Windows program"], ["guild", "Guild Tools"], ["premium", "Premium"], ["terms", "Terms of Service"], ["cookies", "Cookies & Tracking"]] as const;

export function LegalPage() {
  // the premium terms are shown once premium is (hidden until the launch)
  const showPremium = premiumVisible();
  const showIslands = islandsVisible();
  useSeo({
    title: "Legal | Blackmarket Reader",
    description: "Legal and compliance information for Blackmarket Reader.",
    canonical: "https://blackmarketreader.com/legal"
  });

  // "/legal#reader": the browser looked for the section before the page was drawn
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  return (
    <div className="site legal">
      <SiteBar />
      <div className="legal-shell">
        <header>
          <h1>Legal &amp; Compliance</h1>
          <nav aria-label="On this page">
            {SECTIONS.map(([id, name]) => (id === "premium" && !showPremium ? null : <a key={id} href={`#${id}`}>{name}</a>))}
          </nav>
        </header>
        <main>

        <section className="legal-section" id="impressum">
          <h2>Impressum</h2>
          <p><strong>Operator:</strong> Leon Neuhaus (Blackmarket Reader)</p>
          <p><strong>Email:</strong> blackmarketreader@gmail.com</p>
        </section>

        <section className="legal-section" id="privacy">
          <h2>Privacy Policy</h2>
          <p>
            We process minimal user data required for authentication and service delivery
            (e.g., email address for login, technical logs, and IP-based security checks).
          </p>
          <ul>
            <li>Data collected: login email, access timestamps, device/session metadata.</li>
            <li>Purpose: authentication, security, service reliability, and support.</li>
            <li>Error reports: when something breaks on a page, your browser sends us a technical error report (the error message, the page and your browser name and system) so we can fix it. We don't add your account details or IP address to it, mask email addresses in it, and delete it once the problem is fixed.</li>
            <li>Guild tools: what you save there (see Guild Tools below).</li>
            {showIslands ? (
              <>
                <li>
                  Islands reminders, only if you turn them on: when something on your islands is ready, the address of your
                  browser at its message service (Google, Mozilla, Microsoft or Apple, which deliver the message encrypted),
                  and for a private channel on our Discord your Discord user id. That channel is seen by you, the people you
                  invite and our server team. Turning a reminder off or deleting the channel removes this.
                </li>
                <li>
                  A guild's private channel on our Discord, only if the leader of a guild island makes one: the Discord user
                  id of whoever made it. Who joins with the guild's code is kept by Discord, not by us. The channel is seen by
                  the people let in and our server team. Deleting the channel or the guild island removes this.
                  If you connect your Discord there, your Discord user id is kept with your account, so that you can be
                  called when your regear is ready. Disconnecting removes it.
                </li>
                <li>
                  Islands battle trophies, only if you link a character: its name, guild and its best kills from Albion's
                  public killboard. Everyone sees them in the ranking of the best kills, and visitors see them on your island.
                  Its total kill fame is noted once a day, for up to 400 days. Only you see that.
                  Unlinking the character deletes this.
                </li>
                <li>
                  Islands, when you are signed in: your island plan with its chests and timers. The ranking shows the name you
                  entered there and one total: what you have stored and your silver together. Never what lies in your chests or how much of it is silver.
                  Total and place are noted once a day, for up to 400 days: everyone can see how they changed.
                </li>
                <li>
                  A guild island: its chests, sets of gear and regears, and from the chest logs its officers paste who put in or
                  took out what and when (the in-game name, the newest 600 lines). Everyone on that guild island sees this.
                  A regear says when, where and to whom your character died, both sides' item power, what you wore and its value,
                  the killer's weapon (from Albion's public killboard) and what you wrote, the officer's comment, what you get
                  and who marked it as picked up. These details of your regear only you and the officers see. Officers can
                  also give regears for a whole fight, to players of the guild who did not ask. If the guild has a Discord channel, it is
                  posted there too. Finished ones are removed after 30 days, and leaving the guild island removes your open
                  requests. The list of what the guild needs shows everyone there who ordered something, who crafts or buys it, and who
                  brought what (the newest 300 entries). Loot splits say what the loot brought, who was there, what each one
                  gets and who was paid by whom. Officers see all of it, you see your own part. In the guild's Discord channel
                  stand the total and the names of who was not paid yet, not what each one gets. Paid ones are removed after
                  30 days, when the next one is written down. Leaving the guild island keeps your name in them, not your account. Only a player's own account opens their part. If officers connect the guild, its members, activity and fights are shown from Albion's killboard. Deleting the guild island removes all of it on this site.
                </li>
              </>
            ) : null}
            <li>No advertising: the site shows no ads and sells no data.</li>
            <li>
              Service providers: Supabase (accounts and database), Vercel (hosting, anonymous visitor statistics),
              Resend (sends the account emails, such as password reset links){showPremium ? ", Stripe (Premium payments, see Premium below)" : ""} and,
              only if you connect a webhook or a channel there, Discord.
            </li>
            <li>Retention: kept only as long as needed for account operation or legal duties.</li>
            <li>Rights: you can request access, correction, or deletion of your data.</li>
          </ul>
        </section>

        {showIslands ? (
          <section className="legal-section" id="reader">
            <h2>Blackmarketreader.com for Windows</h2>
            <p>
              A small program you can start on your PC while you play. It fills your island on the Islands page. You don't
              need it for anything else on this site.
            </p>
            <h3>What it reads</h3>
            <p>
              It listens to the network packets between your PC and Albion's game servers (UDP ports 5055 and 5056).
              Everything else that passes is dropped at once. Out of the game's messages it takes only this, and only while you
              stand on an island of your own:
            </p>
            <ul>
              <li>The island: its city and level, which server you play on, and where the buildings stand.</li>
              <li>Buildings: farms, pastures, kennels, houses and crafting stations, with their tier and place.</li>
              <li>Plants and animals: which ones, and since when they grow. What you harvest.</li>
              <li>Laborers: which ones, their tier, the journal they work on and when they are back.</li>
              <li>Chests and bank tabs: the names of the tabs, and of those you open the items with their amounts.</li>
              <li>Your focus: how much you had when you got to the island, and how much you can have.</li>
              <li>Your silver and gold: how much your character has while you are on the island. It counts in your total in the ranking. Others see only that total there, never how much of it is silver, and visitors of your island see nothing of it.</li>
            </ul>
            <h3>What it does not pass on</h3>
            <ul>
              <li>Names: your character's name leaves the program only as a short code, so the page can keep several characters apart. The code is worked out from the name, so whoever knows the name can check it.</li>
              <li>To know which island is yours it compares the owner's name with yours, inside the program. Neither is kept or passed on.</li>
              <li>Chat, other players, their positions, fights and trades: not read out.</li>
              <li>Islands of others and guild islands: nothing is read there.</li>
              <li>Your Albion login: not read out. The program does not open the game, its files or its memory.</li>
            </ul>
            <h3>Where it goes</h3>
            <ul>
              <li>Only to the Islands page in the browser on the same PC (address 127.0.0.1, port 47655). Only our own website is let in, and only after you clicked Allow in the program. The program itself sends nothing of this to the internet.</li>
              <li>The program asks our website when it starts and every six hours whether there is a newer version. It sends nothing about you with it; like for every page you open, our server sees your IP address. A new version is only put in place after you clicked Update.</li>
              <li>The page puts it into your island plan. Without an account the plan stays in your browser. Signed in, it is saved to your account like a plan you typed in (see Privacy Policy above).</li>
              <li>To name the items in your chests, the page loads the list of all items from our server. It does not send what is in your chests for that. To show what they are worth, it asks our server for the prices of the items you have.</li>
              <li>If you linked a character for Battle trophies, the page sends us the short code once, to confirm that the character is yours.</li>
            </ul>
            <h3>What it changes on your PC</h3>
            <ul>
              <li>It asks for administrator rights, because Windows lets nobody else listen to the network.</li>
              <li>While it runs there is a firewall rule named "Blackmarketreader.com", so Windows lets the game's packets through to it. The rule is removed when you quit.</li>
              <li>It keeps two small files in %LocalAppData%\BlackmarketReader. allowed-pages.txt holds the pages you allowed; delete it to be asked again.</li>
              <li>last-run.txt helps to find a mistake: when an island was read and left, and which kinds of messages came (their numbers and how they are built, never what they said). It is written anew on every start and stays on your PC, unless you send it to us yourself.</li>
              <li>It only starts with Windows if you turn on "Start with Albion" in the program. Then it puts a copy of itself into Program Files\Blackmarketreader.com and makes a task named "Blackmarketreader.com" in Windows' task planner. Until Albion runs it listens to nothing; it only looks at the names of the running programs to see whether Albion is one of them. The same switch turns it off and removes the task.</li>
              <li>To remove everything, turn that switch off, quit the program and delete it, together with the two folders named here.</li>
            </ul>
            <h3>Is it allowed?</h3>
            <p>
              It is not an official program. Albion's technical lead wrote about programs that listen to the network:{" "}
              <a href="https://forum.albiononline.com/index.php/Thread/51604-Is-it-allowed-to-scan-your-internet-trafic-and-pick-up-logs/?postID=512670#post512670" target="_blank" rel="noopener">
                "As long as you just look and analyze we are ok with it."
              </a>{" "}
              That is why this one can only look: every build is checked for functions that could send to the game or touch
              another program, and refused if it has one. Still, only Sandbox Interactive can promise anything, so you use it
              at your own risk. The{" "}
              <a href="https://github.com/LeonWWImmo/Albion_Blackmarketreader/tree/main/reader" target="_blank" rel="noopener">
                source code
              </a>{" "}
              is public.
            </p>
          </section>
        ) : null}

        <section className="legal-section" id="guild">
          <h2>Guild Tools</h2>
          <p>
            The guild pages show public game data from Albion Online's killboard (guild and player names, fame,
            kills, deaths and fights) and market prices from the Albion Online Data Project. Looking at a guild
            needs no account and stores nothing about you.
          </p>
          <p>With an account, the following is saved to it, and only you can see it:</p>
          <ul>
            <li>
              Marked guilds: the guild you marked on each server (one each on Europe, America and Asia). While anyone has a guild marked, a snapshot of its members'
              public game data (name, fame, guild membership) is saved once a day, to show activity, who joined
              and who left.
            </li>
            <li>Regear: the deaths you ticked as paid and the fights you marked.</li>
            <li>
              Bank log and loot splits: the guild chest log you paste and the splits you save. A chest log
              contains the in-game names of other players and what they put in or took out of the chest.
              Only paste logs of guilds you play in.
            </li>
            <li>
              Discord report: the webhook link you give is kept on our server only and never shown in the page
              again. Once a day the guild's report is sent to it, which makes Discord process it under its own
              terms. Removing the webhook in the Discord tab stops it.
            </li>
          </ul>
          <p>
            When your account is deleted (write to us), all of it is deleted with it. You can also remove a
            chest log, a split, a mark or the webhook yourself at any time on the guild pages. In-game names are public game data; if you want
            your name removed from a stored snapshot, write to us.
          </p>
        </section>

        {showPremium ? (
          <section className="legal-section" id="premium">
            <h2>Premium</h2>
            <p>
              Premium is an optional monthly subscription. Every free tool stays free; Premium adds convenience on
              top: live prices every 30 minutes, the City Crafter, the Enchant Flipper, the Focus Planner, price alerts and Guild Pro.
            </p>
            <ul>
              <li>
                Price: shown on the Premium page and at checkout, taxes included. Premium belongs to your account
                and is not shared with other accounts.
              </li>
              <li>
                Payment: handled by Stripe. With Stripe Managed Payments the seller of record shown at checkout
                sells you the subscription, takes the payment, charges sales tax or VAT and sends the receipt. We
                never see your card or bank details.
              </li>
              <li>
                Free trial: an account that never had Premium gets the first 3 days free, once per account and once
                per card. A card is needed to start it. When the 3 days end, the subscription starts and the first
                month is charged, unless you cancel before: then nothing is charged. We send a reminder by email a
                day before the trial ends. If that first payment does not go through, Premium stops until the card
                is updated.
              </li>
              <li>
                Renewal and cancelling: the subscription renews every month until you cancel it. Cancel at any time
                in your account panel (Premium, Manage subscription): Premium stays active until the end of the
                month you paid for, and nothing is charged after that.
              </li>
              <li>
                Refunds and the right of withdrawal follow the seller of record's terms of sale shown at checkout
                and the law of your country. A problem with a payment? Write to us.
              </li>
              <li>
                What we store: your Stripe customer number, the subscription's status and its dates, so the site
                knows that your account has Premium. For the free trial also Stripe's fingerprint of the card (a code
                that recognises the same card again, not the card number), so each card gets one trial.
              </li>
              <li>
                Premium uses data from third parties (Albion Online Data Project, Albion Online's game data). If a
                source stops, a feature can change or end. If Premium ends as a whole, running subscriptions are
                cancelled and not charged again.
              </li>
            </ul>
          </section>
        ) : null}

        <section className="legal-section" id="terms">
          <h2>Terms of Service</h2>
          <p>
            By using this service you agree to follow the usage rules and acknowledge
            that market data can change rapidly. This tool provides informational signals
            and does not guarantee profit.
          </p>
          <ul>
            <li>Use at your own risk; prices and profitability are volatile.</li>
            <li>No resale of data without written permission.</li>
            <li>Accounts may be suspended for abuse or automated scraping.</li>
          </ul>
        </section>

        <section className="legal-section" id="cookies">
          <h2>Cookies & Tracking</h2>
          <p>
            We use no advertising and no tracking cookies. The browser storage we use is needed for the
            site to work: your login session and your settings (server region, style, closed hints).
          </p>
          <ul>
            <li>
              Visitor statistics: Vercel Web Analytics and Speed Insights count page views and measure loading
              speed without cookies and without identifying you.
            </li>
            <li>
              Server statistics: each page load adds one to a daily count of the server region chosen in your
              browser (Europe, America or Asia). Only the number per day and region is kept, nothing about you.
              Once a week the same count also adds one to the look you use (light, dark or city), again only a number.
            </li>
            <li>Fonts are loaded from Google Fonts, which sees your IP address when your browser loads them.</li>
            <li>Item pictures are loaded from Albion Online's render service (render.albiononline.com).</li>
          </ul>
        </section>
        </main>
      </div>
      <SiteFoot />
    </div>
  );
}
