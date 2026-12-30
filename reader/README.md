# Blackmarketreader.com for Windows

A small Windows program that shows your Albion on the website. So far it reads your island: it fills the [island planner](https://blackmarketreader.com/islands) while you
play Albion Online. It listens to what the game's server already sends to your PC, picks out what
concerns **your own island**, and hands it to the open page on the same PC.

## What it reads

Only while you stand on an island of yours: its level and city, buildings, plants and animals with their
growing time, laborers and their jobs, what lies in the chests and bank tabs you open, the names of the other
bank tabs, and your focus, silver and gold.

## What it does not do

- It sends nothing to the game and changes nothing in it. It does not read or touch the game's memory or files.
  `build.ps1` proves it on the finished program: it looks up every Windows function the program calls and
  deletes the program when one could send to the network, open a connection to somewhere, touch another
  process or load native code.
- It does not pass on chat, other players, or character names. Your character is a short code, made on your
  PC, so the page can keep several characters apart.
- It tells no server on the internet anything. It only asks blackmarketreader.com now and then whether there is a newer
  version (see below). The page connects to it at `127.0.0.1:47655`; only
  blackmarketreader.com (and `localhost` for trying it out) is accepted, and only after you clicked Allow.

Signed in, the page keeps your island plan with your account, as it does without this program.

On every start it writes `%LocalAppData%\BlackmarketReader\last-run.txt` anew: when an island came and went, and which
kinds of messages came (numbers and field kinds, never their content). It stays on the PC and helps when something
was not read.

## Start with Albion

The switch at the bottom of the window. It makes a task in Windows' task planner that starts the program when you sign in to
Windows: without a window, next to the clock. It then listens to nothing until a program whose name starts with "Albion"
runs (it looks at the names every 15 seconds). Measured while waiting: 28 MB of memory, no processor time to speak of.
The task has administrator rights, so it starts a copy in `Program Files\Blackmarketreader.com`, where nobody
without them can change it. Turning the switch off removes the task and the copy (the copy only when the program was
started from another place; else it goes with the next such start).

## Newer versions

It loads `https://blackmarketreader.com/download/version.json` at the start and every six hours. A newer version is offered in the
window and put in place after a click. `version.json` is signed: the program carries the public key and takes nothing
that was not signed with the private one, which is not on the website and not in this repository.

## Good to know

- Windows asks for administrator rights: listening to the network (a raw socket) is not possible without.
  While it runs there is a firewall rule for it, removed when it ends.
- The program is not signed, so Windows warns about an unknown publisher. You can build it yourself.
- Albion encrypts some connections, and a game update may give the messages new numbers. The program notices
  the latter and says so; it needs an update then.
- It is no official program. Albion's technical lead on programs that listen to the network: "As long as you just
  look and analyze we are ok with it. The moment you modify or manipulate something or somehow interfere with our
  services we will react" ([forum](https://forum.albiononline.com/index.php/Thread/51604-Is-it-allowed-to-scan-your-internet-trafic-and-pick-up-logs/?postID=512670#post512670)).
  Nobody but Sandbox Interactive can promise anything beyond that. Use it at your own risk.

## Build

No SDK needed, it uses the C# compiler that is part of Windows:

```powershell
$env:BMR_READER_KEY = "<file with the signing key>"
.\build.ps1          # the program and version.json -> ..\Albion_ProfitChecker\ui\public\download\
.\build.ps1 -Test    # a build that plays a recording instead of listening -> out\reader-test.exe
node check.mjs       # after both: made-up recordings and what the program has to read out of them, updates it must take or refuse
```

| File | What |
|---|---|
| `Capture.cs` | listens to UDP from Albion's servers (ports 5055, 5056) |
| `Photon.cs` | takes the game's messages apart |
| `Island.cs` | picks the facts about the player's own island |
| `Notes.cs` | writes `last-run.txt` |
| `PageServer.cs` | hands them to the page (WebSocket on 127.0.0.1) |
| `Window.cs` | window, tray icon, the question |
| `Autostart.cs` | the switch "Start with Albion" |
| `Update.cs` | newer versions |
| `Program.cs` | start and end, the version, the firewall rule |
| `Replay.cs` | plays a recording (test build only) |
