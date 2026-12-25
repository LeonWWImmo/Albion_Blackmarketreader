// Blackmarket Reader, Island Reader: the small window that says what is going on, the question before a
// page may read along, and the start and end of everything. See README.md.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Blackmarket Reader: Island Reader")]
[assembly: AssemblyProduct("Blackmarket Reader")]
[assembly: AssemblyDescription("Fills your island plan on blackmarketreader.com while you play Albion Online")]
[assembly: AssemblyVersion("1.0.1.0")]

namespace IslandReader
{
    static class Program
    {
        const int Port = 47655;

        static readonly object Gate = new object();
        static PageServer pages;
        static Island island;

        [STAThread]
        static int Main(string[] args)
        {
#if TEST
            return Replay.Run(args);
#else
            bool first;
            using (new Mutex(true, "BlackmarketReaderIslandReader", out first))
            {
                if (!first) return Say("The Island Reader is already running. Look for it next to the clock.");
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var window = new Window())
                {
                    try { Start(Port, window.MayRead); }
                    catch (SocketException) { return Say("Port " + Port + " on this PC is used by another program. Close it and start the Island Reader again."); }
                    var streams = new Dictionary<bool, PhotonStream> { { true, new PhotonStream() }, { false, new PhotonStream() } };
                    using (pages)
                    using (new FirewallRule())
                    using (var capture = new Capture((b, start, length, incoming, region) =>
                    {
                        lock (Gate) Packet(streams[incoming], b, start, length, region);
                    }))
                    {
                        window.Status = () =>
                        {
                            lock (Gate) return Tuple.Create(island.State, pages.Count, capture.Count > 0);
                        };
                        Application.Run(window);
                    }
                }
            }
            return 0;
#endif
        }

        static int Say(string text)
        {
            MessageBox.Show(text, "Island Reader", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 1;
        }

        internal static void Start(int port, Func<string, bool> mayRead)
        {
            island = new Island(line => pages.Send(line));
            pages = new PageServer(port, Gate, mayRead, () => island.Known().ToList());
        }

        internal static void Packet(PhotonStream stream, byte[] b, int start, int length, string region)
        {
            lock (Gate)
            {
                island.Server(region);
                foreach (Message m in stream.Packet(b, start, length)) island.Take(m);
            }
        }
    }

#if !TEST
    /// <summary>Lets answers from Albion's servers through Windows Firewall to this program, only while it runs.</summary>
    sealed class FirewallRule : IDisposable
    {
        const string Name = "Blackmarket Reader Island Reader";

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

    sealed class Window : Form
    {
        const string IslandsPage = "https://blackmarketreader.com/islands";
        static readonly Color Back = Color.FromArgb(12, 14, 18), Bright = Color.FromArgb(230, 237, 243), Muted = Color.FromArgb(148, 163, 184), Gold = Color.FromArgb(224, 178, 82), Green = Color.FromArgb(74, 222, 128);

        public Func<Tuple<string, int, bool>> Status;
        readonly Label page, game;
        readonly NotifyIcon tray;
        readonly HashSet<string> refused = new HashSet<string>();
        readonly object asking = new object();
        bool closing;

        public Window()
        {
            Text = "Island Reader";
            Font = new Font("Segoe UI", 10);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(400, 292);
            BackColor = Back;
            ForeColor = Bright;
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            Icon = SystemIcons.Application;
            using (var picture = new Bitmap(32, 32))
            {
                using (Graphics g = Graphics.FromImage(picture))
                using (var gold = new SolidBrush(Gold))
                using (var green = new SolidBrush(Color.FromArgb(63, 122, 58)))
                {
                    g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                    g.FillEllipse(green, 1, 15, 30, 14);
                    g.FillPolygon(gold, new[] { new Point(16, 3), new Point(26, 12), new Point(6, 12) });
                    g.FillRectangle(gold, 9, 12, 14, 9);
                }
                Icon = Icon.FromHandle(picture.GetHicon());
            }

            Line("Island Reader", 20, 16, Bright, new Font("Segoe UI Semibold", 15));
            Line("Fills your island plan while you play.", 20, 48, Muted);
            page = Line("", 20, 86, Muted);
            game = Line("", 20, 112, Muted);
            Line("It only listens to what the game already sends to this PC.\nIt reads your own island: buildings, plants, animals,\nlaborers and chests you open. No chat, no other players.", 20, 148, Muted);
            var open = new Button { Text = "Open my islands", Location = new Point(20, 236), Size = new Size(170, 38), FlatStyle = FlatStyle.Flat, BackColor = Gold, ForeColor = Color.FromArgb(26, 18, 4) };
            open.FlatAppearance.BorderSize = 0;
            open.Click += (s, e) => Browse();
            Controls.Add(open);
            var quit = new Button { Text = "Quit", Location = new Point(200, 236), Size = new Size(90, 38), FlatStyle = FlatStyle.Flat, ForeColor = Bright };
            quit.FlatAppearance.BorderColor = Color.FromArgb(40, 48, 59);
            quit.Click += (s, e) => Quit();
            Controls.Add(quit);

            tray = new NotifyIcon { Icon = Icon, Text = "Island Reader", Visible = true };
            tray.DoubleClick += (s, e) => Reopen();
            tray.ContextMenu = new ContextMenu(new[] { new MenuItem("Show", (s, e) => Reopen()), new MenuItem("Quit", (s, e) => Quit()) });
            var clock = new System.Windows.Forms.Timer { Interval = 700 };
            clock.Tick += (s, e) => Redraw();
            clock.Start();
            IntPtr made = Handle; // MayRead calls back into this window from another thread
        }

        Label Line(string text, int x, int y, Color color, Font font = null)
        {
            var label = new Label { Text = text, Location = new Point(x, y), AutoSize = true, ForeColor = color };
            if (font != null) label.Font = font;
            Controls.Add(label);
            return label;
        }

        void Redraw()
        {
            if (Status == null) return;
            Tuple<string, int, bool> now = Status();
            Set(page, now.Item2 > 0 ? "●  Connected to the page" : "○  Open the Islands page and click Connect", now.Item2 > 0);
            string text = now.Item1 == "changed" ? "○  Albion was updated: get the new Island Reader"
                : !now.Item3 ? "○  Windows does not let it listen. Start it as administrator."
                : now.Item1 == "mine" ? "●  Reading your island"
                : now.Item1 == "other" ? "●  Not your own island: nothing is read"
                : now.Item1 == "game" ? "●  Albion found. Go to your island"
                : "○  Waiting for Albion. Change the zone once";
            Set(game, text, now.Item1 != "" && now.Item1 != "changed" && now.Item3);
        }
        static void Set(Label label, string text, bool good)
        {
            if (label.Text != text) label.Text = text;
            label.ForeColor = good ? Green : Muted;
        }

        /// <summary>Through Explorer, so the browser does not get this program's administrator rights.</summary>
        static void Browse()
        {
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + IslandsPage + "\"") { UseShellExecute = false });
        }

        void Reopen()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }
        void Quit()
        {
            closing = true;
            Close();
        }
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!closing && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
                tray.ShowBalloonTip(3000, "Island Reader", "Still running here. Right-click to quit.", ToolTipIcon.None);
            }
            else tray.Visible = false;
            base.OnFormClosing(e);
        }

        // ---- the question before a page may read along

        static string AllowedFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BlackmarketReader", "island-reader-allowed.txt"); }
        }

        /// <summary>Whether this page may read; asks the player the first time.</summary>
        public bool MayRead(string origin)
        {
            lock (asking)
            {
                if (refused.Contains(origin)) return false;
                if (File.Exists(AllowedFile) && File.ReadAllLines(AllowedFile).Contains(origin)) return true;
                var answer = (DialogResult)Invoke((Func<DialogResult>)(() =>
                {
                    Reopen();
                    return MessageBox.Show(this, origin + "\n\nMay this page read your island while you play?\n\nIt gets the buildings, plants, animals, laborers and opened chests of your own island. You can end it any time: quit this program.", "Island Reader", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2);
                }));
                if (answer != DialogResult.Yes)
                {
                    refused.Add(origin); // until the next start
                    return false;
                }
                Directory.CreateDirectory(Path.GetDirectoryName(AllowedFile));
                File.AppendAllText(AllowedFile, origin + Environment.NewLine);
                return true;
            }
        }
    }
#endif
}
