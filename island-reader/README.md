# Island Reader

A small Windows program that fills the [island planner](https://blackmarketreader.com/islands) while you
play Albion Online. It listens to what the game's server already sends to your PC, picks out what
concerns **your own island**, and hands it to the open page on the same PC.

## What it reads

Only while you stand on an island of yours: its level and city, buildings, plants and animals with their
growing time, laborers and their jobs, and what lies in the chests and bank tabs you open.

## What it does not do

- It sends nothing to the game and changes nothing in it. It does not read or touch the game's memory or files.
- It does not pass on chat, other players, or character names. Your character is a short code, made on your
  PC, so the page can keep several characters apart.
- It talks to no server on the internet. The page connects to it at `127.0.0.1:47655`; only
  blackmarketreader.com (and a developer's `localhost:5199`) is accepted, and only after you said yes.

Signed in, the page keeps your island plan with your account, as it does without this program.

## Good to know

- Windows asks for administrator rights: listening to the network (a raw socket) is not possible without.
  While it runs there is a firewall rule for it, removed when it ends.
- The program is not signed, so Windows warns about an unknown publisher. You can build it yourself.
- Albion encrypts some connections, and a game update may change the messages. Then nothing or only a part
  is read until this program is updated.
- Sandbox Interactive does not support such programs. Use it at your own risk.

## Build

No SDK needed, it uses the C# compiler that is part of Windows:

```powershell
.\build.ps1          # the program -> ..\Albion_ProfitChecker\ui\public\download\island-reader.exe
.\build.ps1 -Test    # a build that plays a recording instead of listening -> out\island-reader-test.exe
```

| File | What |
|---|---|
| `Capture.cs` | listens to UDP from Albion's servers (ports 5055, 5056) |
| `Photon.cs` | takes the game's messages apart |
| `Island.cs` | picks the facts about the player's own island |
| `PageServer.cs` | hands them to the page (WebSocket on 127.0.0.1) |
| `Program.cs` | window, tray icon, the question, start and end |
| `Replay.cs` | plays a recording (test build only) |
