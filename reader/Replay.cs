// Only in the test build: plays a recording ("t": time, "d": in or out, "r": the server, eu when left out, "x": the packet as hex, one JSON
// object a line) instead of listening, without a window and without administrator rights.
//   reader-test.exe <recording> [--speed 20] [--port 47655] [--print] [--wait]
//   reader-test.exe --shoot <folder>      pictures of the window
//   reader-test.exe --show [--yes] [--quiet] [--port 47655]   the window and the connection to the page, without the game
//   reader-test.exe --update <address> <own version> <file>   looks for a newer version there and puts it in the file's place
//   reader-test.exe --task <file>         writes the task for "Start with Albion" there, for a look
#if TEST
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;

namespace IslandReader
{
    static class Replay
    {
        static readonly Regex Line = new Regex("^\\{\"t\": ?([0-9.]+), ?\"d\": ?\"(in|out)\"(?:, ?\"r\": ?\"([a-z]+)\")?.*\"x\": ?\"([0-9a-f]+)\"");

        public static int Run(string[] args)
        {
            if (args[0] == "--shoot") return Shoot(args[1]);
            if (args[0] == "--show") return Show(Array.IndexOf(args, "--yes") >= 0, Array.IndexOf(args, Autostart.Quiet) >= 0, int.Parse(Option(args, "--port", "47655")));
            if (args[0] == "--update") return Renew(args[1], int.Parse(args[2]), args[3]);
            if (args[0] == "--task")
            {
                File.WriteAllText(args[1], Autostart.Task("C:\\Program Files\\Blackmarketreader.com\\blackmarketreader.exe", System.Security.Principal.WindowsIdentity.GetCurrent().Name), System.Text.Encoding.Unicode);
                return 0;
            }
            double speed = double.Parse(Option(args, "--speed", "20"), CultureInfo.InvariantCulture);
            if (Array.IndexOf(args, "--print") >= 0)
            {
                var island = new Island(Console.WriteLine);
                Play(args[0], 0, (stream, b, region) => Program.Take(island, stream.Packet(b, 0, b.Length), region));
                Console.WriteLine("--- known");
                foreach (string s in island.Known()) Console.WriteLine(s);
                return 0;
            }
            Program.Start(int.Parse(Option(args, "--port", "47655")), origin => true, origin => true);
            Console.WriteLine("ready");
            Play(args[0], speed, (stream, b, region) => Program.Packet(stream, b, 0, b.Length, region));
            Console.WriteLine("done");
            if (Array.IndexOf(args, "--wait") >= 0) Thread.Sleep(Timeout.Infinite);
            return 0;
        }

        static int Shoot(string folder)
        {
            using (var window = new Window())
            {
                window.Shoot(Window.View.Home, new Status(), Path.Combine(folder, "app-home.png"));
                window.Shoot(Window.View.Islands, new Status { Pages = 1 }, Path.Combine(folder, "app-islands.png"));
                window.Shoot(Window.View.Islands, new Status { Pages = 1, Game = "mine", Region = "eu" }, Path.Combine(folder, "app-live.png"));
                window.Shoot(Window.View.Ask, new Status(), Path.Combine(folder, "app-ask.png"));
                window.Found(NewVersion.Made(Program.Version + 1));
                window.Shoot(Window.View.Home, new Status { Pages = 1, Game = "mine", Region = "eu" }, Path.Combine(folder, "app-update.png"));
                window.Shoot(Window.View.Islands, new Status { Pages = 1, Game = "mine", Region = "eu" }, Path.Combine(folder, "app-update2.png"));
                window.End();
            }
            return 0;
        }

        static int Renew(string site, int own, string file)
        {
            NewVersion.Site = site;
            NewVersion found = NewVersion.Look(own);
            Console.WriteLine(found == null ? "none" : found.Install(file) ?? "installed " + found.Version);
            return 0;
        }

        /// <summary>yes: the question is answered by itself after a moment, for a check without hands.</summary>
        static int Show(bool yes, bool quiet, int port)
        {
            using (var window = new Window(quiet))
            {
                Program.Start(port, origin => false, window.MayRead);
                window.Now = () => Program.Now(true);
                window.Opened = () => Console.WriteLine("opened");
                var clock = new System.Windows.Forms.Timer { Interval = 1500 };
                clock.Tick += (s, e) => { if (yes && window.Current == Window.View.Ask) window.Answer(true); };
                clock.Start();
                Console.WriteLine("ready");
                System.Windows.Forms.Application.Run(window);
            }
            return 0;
        }

        static string Option(string[] args, string name, string otherwise)
        {
            int at = Array.IndexOf(args, name);
            return at >= 0 ? args[at + 1] : otherwise;
        }

        static void Play(string file, double speed, Action<PhotonStream, byte[], string> packet)
        {
            var streams = new Dictionary<string, PhotonStream> { { "in", new PhotonStream() }, { "out", new PhotonStream() } };
            double first = 0;
            var clock = System.Diagnostics.Stopwatch.StartNew();
            foreach (string line in File.ReadLines(file))
            {
                Match m = Line.Match(line);
                if (!m.Success) continue;
                double t = double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
                if (first == 0) first = t;
                double early = speed > 0 ? (t - first) * 1000 / speed - clock.ElapsedMilliseconds : 0;
                if (early > 15) Thread.Sleep((int)early);
                string x = m.Groups[4].Value;
                var b = new byte[x.Length / 2];
                for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(x.Substring(i * 2, 2), 16);
                packet(streams[m.Groups[2].Value], b, m.Groups[3].Success ? m.Groups[3].Value : "eu");
            }
        }
    }
}
#endif
