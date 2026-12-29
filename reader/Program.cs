// Blackmarketreader.com for Windows: the start and end of everything. The window is in Window.cs. See README.md.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Blackmarketreader.com")]
[assembly: AssemblyProduct("Blackmarketreader.com")]
[assembly: AssemblyDescription("Your Albion, live on blackmarketreader.com")]
[assembly: AssemblyVersion(IslandReader.Program.VersionName)]

namespace IslandReader
{
    static class Program
    {
        /// <summary>One more for every program the players get: a page asks for the newer one when this is too low, and the program updates itself by it.</summary>
        internal const int Version = 5;
        internal const string VersionName = "5.0.0.0";
        const int Port = 47655;
        const string One = "BlackmarketReaderIslandReader", Show = "BlackmarketReaderShow";

        static readonly object Gate = new object();
        static PageServer pages;
        static Island island;

        [STAThread]
        static int Main(string[] args)
        {
#if TEST
            return Replay.Run(args);
#else
            bool quiet = args.Contains(Autostart.Quiet);
            using (var one = new Mutex(false, One))
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, Show))
            {
                bool first;
                try { first = one.WaitOne(args.Contains(Updated) ? 20000 : 0); } // after an update the old one is still ending
                catch (AbandonedMutexException) { first = true; }
                if (!first)
                {
                    if (!quiet) show.Set(); // the one that runs comes to the front
                    return 0;
                }
                NewVersion.Tidy(Application.ExecutablePath);
                Autostart.Tidy();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var window = new Window(quiet))
                {
                    try { Start(Port, window.Knows, window.MayRead); }
                    catch (SocketException) { return Say("Port " + Port + " on this PC is used by another program. Close it and start this one again."); }
                    var streams = new Dictionary<bool, PhotonStream> { { true, new PhotonStream() }, { false, new PhotonStream() } };
                    using (pages)
                    using (new FirewallRule())
                    using (var capture = new Capture((b, start, length, incoming, region) =>
                    {
                        lock (Gate) Packet(streams[incoming], b, start, length, region);
                    }, () => !quiet || window.Seen))
                    {
                        window.Now = () => Now(capture.Count > 0 || capture.Resting);
                        window.Opened = capture.Look;
                        new Thread(() => { while (show.WaitOne()) window.Front(); }) { IsBackground = true }.Start();
                        window.LookForUpdates();
                        Application.Run(window);
                    }
                }
            }
            return 0;
#endif
        }

        /// <summary>Started by the version before, which is about to end.</summary>
        internal const string Updated = "--updated";

        static int Say(string text)
        {
            MessageBox.Show(text, "Blackmarketreader.com", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 1;
        }

        internal static Status Now(bool listening)
        {
            lock (Gate) return new Status { Game = island.State, Region = island.Region, Pages = pages.Count, Listening = listening };
        }

        internal static void Start(int port, Func<string, bool> known, Func<string, bool> mayRead)
        {
#if TEST
            island = new Island(line => pages.Send(line));
#else
            island = new Island(line => pages.Send(line), new Notes(Notes.File_));
#endif
            pages = new PageServer(port, Gate, known, mayRead, () => island.Known().ToList());
        }

        internal static void Packet(PhotonStream stream, byte[] b, int start, int length, string region)
        {
            lock (Gate)
            {
                Take(island, stream.Packet(b, start, length), region);
            }
        }

        /// <summary>
        /// A single packet from another of Albion's servers does not mean the player went there (the game may ask them for
        /// news): only coming into the world does.
        /// </summary>
        internal static void Take(Island island, List<Message> messages, string region)
        {
            if (island.Region == null) island.Server(region);
            foreach (Message m in messages)
            {
                if (m.Kind == Kind.Response && m.Code == Island.OpJoin && m.Result == 0) island.Server(region);
                if (region == island.Region) island.Take(m);
            }
        }
    }

#if !TEST
    /// <summary>Lets answers from Albion's servers through Windows Firewall to this program, only while it runs.</summary>
    sealed class FirewallRule : IDisposable
    {
        const string Name = "Blackmarketreader.com";

        public FirewallRule()
        {
            Remove(); // left over when the PC was switched off
            Netsh("add rule name=\"" + Name + "\" dir=in action=allow protocol=udp remoteport=5055,5056 program=\"" + Application.ExecutablePath + "\"");
        }
        static void Remove() { Netsh("delete rule name=\"" + Name + "\""); }
        static void Netsh(string rule)
        {
            var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "netsh.exe"), "advfirewall firewall " + rule) { CreateNoWindow = true, UseShellExecute = false };
            using (Process p = Process.Start(start)) p.WaitForExit(10000);
        }
        public void Dispose() { Remove(); }
    }
#endif
}
