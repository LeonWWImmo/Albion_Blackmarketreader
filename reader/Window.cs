// The window: what to read (Islands so far), what is going on, and the question before a page may read along.
// Drawn by hand on one surface, because Windows' own buttons cannot look like the website.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

namespace IslandReader
{
    /// <summary>What the window shows about the rest of the program.</summary>
    sealed class Status
    {
        /// <summary>See Island.State.</summary>
        public string Game = "";
        public string Region;
        public int Pages;
        public bool Listening = true;
    }

    [DesignerCategory("")]
    sealed class Window : Form
    {
        internal enum View { Home, Islands, Ask }
        sealed class Spot { public RectangleF At; public Action Do; }
        sealed class Question { public string Origin; public bool Yes; public readonly ManualResetEvent Done = new ManualResetEvent(false); }

        const int W = 440, H = 740, Pad = 28;
        const string MainSite = "https://blackmarketreader.com";
        static readonly Color Back = Color.FromArgb(9, 11, 15), Card = Color.FromArgb(18, 22, 28), CardOver = Color.FromArgb(25, 31, 39), Edge = Color.FromArgb(38, 45, 55),
            Bright = Color.FromArgb(240, 244, 248), Muted = Color.FromArgb(148, 163, 184), Dim = Color.FromArgb(104, 118, 138),
            Accent = Color.FromArgb(92, 240, 200), OnAccent = Color.FromArgb(4, 19, 14), Warn = Color.FromArgb(226, 177, 85);
        static readonly Dictionary<string, string> Servers = new Dictionary<string, string> { { "eu", "Europe" }, { "us", "America" }, { "asia", "Asia" } };

        public Func<Status> Now;
        internal View Current;
        readonly float scale;
        readonly Image picture = Picture("island.jpg"), logo = Picture("logo.png");
        readonly NotifyIcon tray;
        readonly System.Windows.Forms.Timer clock;
        readonly List<Spot> spots = new List<Spot>();
        readonly Dictionary<string, Font> fonts = new Dictionary<string, Font>();
        readonly Queue<Question> questions = new Queue<Question>();
        /// <summary>Pages that were told no a moment ago: another tab does not ask again right away.</summary>
        readonly Dictionary<string, DateTime> refused = new Dictionary<string, DateTime>();
        readonly object asking = new object();
        Status now = new Status();
        int over = -1, chosen = -1;
        Point? grip;
        bool closing;
        /// <summary>Started by Windows: no window until the player opens it.</summary>
        bool quiet;
        /// <summary>Whether the window is on screen, for the other threads.</summary>
        public volatile bool Seen;
        /// <summary>Called when the window comes up.</summary>
        public Action Opened;
        bool autostart = Autostart.On, switching, autostartFailed;
        NewVersion update;
        bool updating;
        string updateSays;
        /// <summary>The website that read along last; "Open my island" goes there.</summary>
        string site;

        public Window(bool startQuietly = false)
        {
            quiet = startQuietly;
            using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
            Text = "Blackmarketreader.com";
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            ClientSize = new Size((int)(W * scale), (int)(H * scale));
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Back;
            DoubleBuffered = true;
            KeyPreview = true;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            site = Allowed().LastOrDefault() ?? MainSite;

            tray = new NotifyIcon { Icon = Icon, Text = Text, Visible = true };
            tray.DoubleClick += (s, e) => Reopen();
            tray.BalloonTipClicked += (s, e) => Reopen();
            tray.ContextMenu = new ContextMenu(new[] { new MenuItem("Show", (s, e) => Reopen()), new MenuItem("Quit", (s, e) => Quit()) });
            clock = new System.Windows.Forms.Timer { Interval = 60 };
            clock.Tick += (s, e) =>
            {
                bool seen = Visible && WindowState != FormWindowState.Minimized;
                clock.Interval = seen ? 60 : 1000; // nothing to draw
                if (!seen) return;
                if (Now != null) now = Now();
                Invalidate();
            };
            clock.Start();
            IntPtr made = Handle; // MayRead calls back into this window from another thread
        }

        static Image Picture(string name)
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) return new Bitmap(s);
        }

        // ---- drawing

        Font Face(float size, bool bold)
        {
            string key = size + (bold ? "b" : "");
            Font f;
            if (!fonts.TryGetValue(key, out f)) fonts[key] = f = new Font(bold ? "Segoe UI Semibold" : "Segoe UI", size, FontStyle.Regular, GraphicsUnit.Pixel);
            return f;
        }
        static GraphicsPath Round(RectangleF r, float radius)
        {
            var p = new GraphicsPath();
            float d = radius * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
        static void Fill(Graphics g, RectangleF r, float radius, Color color)
        {
            using (var p = Round(r, radius))
            using (var b = new SolidBrush(color)) g.FillPath(b, p);
        }
        static void Outline(Graphics g, RectangleF r, float radius, Color color, bool dashed = false)
        {
            using (var p = Round(r, radius))
            using (var pen = new Pen(color))
            {
                if (dashed) pen.DashPattern = new float[] { 5, 4 };
                g.DrawPath(pen, p);
            }
        }
        void Write(Graphics g, string text, float x, float y, float size, Color color, bool bold = false)
        {
            using (var b = new SolidBrush(color)) g.DrawString(text, Face(size, bold), b, x, y, StringFormat.GenericTypographic);
        }
        /// <summary>Text broken into lines; returns where it ends.</summary>
        float Lines(Graphics g, string text, float x, float y, float width, float size, Color color)
        {
            SizeF s = g.MeasureString(text, Face(size, false), new SizeF(width, 400), StringFormat.GenericTypographic);
            using (var b = new SolidBrush(color)) g.DrawString(text, Face(size, false), b, new RectangleF(x, y, width + 2, s.Height + 4), StringFormat.GenericTypographic);
            return y + s.Height;
        }
        static void Dot(Graphics g, float x, float y, float r, Color color)
        {
            using (var b = new SolidBrush(color)) g.FillEllipse(b, x - r, y - r, r * 2, r * 2);
        }
        /// <summary>Something to click: returns whether the pointer or the keyboard is on it.</summary>
        bool Clickable(Graphics g, RectangleF at, float radius, Action what)
        {
            int i = spots.Count;
            spots.Add(new Spot { At = at, Do = what });
            if (i == chosen) Outline(g, RectangleF.Inflate(at, 3, 3), radius + 3, Bright);
            return i == over || i == chosen;
        }
        void Button(Graphics g, string text, RectangleF at, bool main, Action what)
        {
            bool on = Clickable(g, at, 12, what);
            Fill(g, at, 12, main ? (on ? Color.FromArgb(135, 247, 217) : Accent) : on ? CardOver : Card);
            if (!main) Outline(g, at, 12, Edge);
            SizeF s = g.MeasureString(text, Face(15, true), 400, StringFormat.GenericTypographic);
            Write(g, text, at.X + (at.Width - s.Width) / 2, at.Y + (at.Height - s.Height) / 2, 15, main ? OnAccent : Bright, true);
        }
        void Link(Graphics g, string text, float x, float y, Action what)
        {
            SizeF s = g.MeasureString(text, Face(13, false), 400, StringFormat.GenericTypographic);
            bool on = Clickable(g, new RectangleF(x - 4, y - 4, s.Width + 8, s.Height + 8), 6, what);
            Write(g, text, x, y, 13, on ? Bright : Muted);
            using (var pen = new Pen(on ? Muted : Edge)) g.DrawLine(pen, x, y + s.Height, x + s.Width, y + s.Height);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.ScaleTransform(scale, scale);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            spots.Clear();
            if (Current == View.Ask && questions.Count == 0) Current = View.Islands;
            if (Current == View.Home) Home(g);
            else if (Current == View.Islands) Islands(g);
            else Ask(g, questions.Peek().Origin);
            Corner(g);
            using (var pen = new Pen(Edge)) g.DrawRectangle(pen, 0, 0, W - 1, H - 1);
        }

        /// <summary>Minimize and close, top right.</summary>
        void Corner(Graphics g)
        {
            var small = new RectangleF(W - 84, 10, 34, 30);
            var close = new RectangleF(W - 46, 10, 34, 30);
            Color c1 = Clickable(g, small, 8, () => WindowState = FormWindowState.Minimized) ? Bright : Muted, c2 = Clickable(g, close, 8, Close) ? Bright : Muted;
            using (var pen = new Pen(c1, 1.4f)) g.DrawLine(pen, small.X + 12, small.Y + 16, small.X + 22, small.Y + 16);
            using (var pen = new Pen(c2, 1.4f))
            {
                g.DrawLine(pen, close.X + 12, close.Y + 10, close.X + 22, close.Y + 20);
                g.DrawLine(pen, close.X + 22, close.Y + 10, close.X + 12, close.Y + 20);
            }
        }

        /// <summary>The island across the top, running out into the dark.</summary>
        void Hero(Graphics g, int height)
        {
            float cut = picture.Height * 0.94f, wide = cut * W / height;
            g.DrawImage(picture, new RectangleF(0, 0, W, height), new RectangleF((picture.Width - wide) / 2, picture.Height - cut, wide, cut), GraphicsUnit.Pixel);
            using (var b = new LinearGradientBrush(new RectangleF(0, -1, W, height + 2), Color.Black, Color.Black, 90f))
            {
                b.InterpolationColors = new ColorBlend
                {
                    Positions = new[] { 0f, 0.35f, 0.72f, 1f },
                    Colors = new[] { Color.FromArgb(120, Back), Color.FromArgb(40, Back), Color.FromArgb(222, Back), Back }
                };
                g.FillRectangle(b, 0, 0, W, height + 1);
            }
        }

        bool Changed { get { return now.Game == "changed"; } }
        bool Reading { get { return now.Pages > 0 && now.Game == "mine"; } }
        /// <summary>What is going on, in one line.</summary>
        string Line()
        {
            return !now.Listening ? "Start it as administrator" : Changed ? "Albion was updated" : Reading ? "Reading your island" : now.Pages == 0 ? "Not connected yet" : now.Game == "" ? "Waiting for Albion" : "Connected";
        }

        void Home(Graphics g)
        {
            Hero(g, 250);
            g.DrawImage(logo, new RectangleF(Pad - 10, 150, 84, 84));
            Write(g, "Blackmarketreader.com", Pad, 238, 27, Bright, true);
            Write(g, "Your Albion, live on the website.", Pad, 278, 15, Muted);

            Write(g, "What do you want to read?", Pad, 330, 13, Dim, true);
            var card = new RectangleF(Pad, 356, W - 2 * Pad, 92);
            bool on = Clickable(g, card, 16, () => Go(View.Islands));
            Fill(g, card, 16, on ? CardOver : Card);
            Outline(g, card, 16, on ? Accent : Edge);
            var thumb = new RectangleF(card.X + 14, card.Y + 14, 64, 64);
            using (var p = Round(thumb, 12))
            {
                GraphicsState s = g.Save();
                g.SetClip(p, CombineMode.Intersect);
                g.DrawImage(picture, thumb, new RectangleF(110, 120, 230, 230), GraphicsUnit.Pixel);
                g.Restore(s);
            }
            Color color = Reading ? Accent : !now.Listening || Changed ? Warn : Muted;
            Write(g, "Islands", card.X + 96, card.Y + 21, 19, Bright, true);
            Dot(g, card.X + 100, card.Y + 61, 4, color);
            Write(g, Line(), card.X + 111, card.Y + 51, 14, color);
            using (var pen = new Pen(on ? Bright : Dim, 1.8f)) g.DrawLines(pen, new[] { new PointF(card.Right - 28, card.Y + 38), new PointF(card.Right - 20, card.Y + 46), new PointF(card.Right - 28, card.Y + 54) });

            if (!Newer(g, 462)) Write(g, "More tools show up here later.", Pad, 470, 13, Dim);
            Foot(g);
        }

        void Foot(Graphics g)
        {
            Start(g, H - 178);
            Write(g, "Version " + Program.Version, W - Pad - 58, H - 46, 13, Dim);
            Link(g, "What exactly is read", Pad, H - 46, () => Browse(site + "/legal#reader"));
        }

        /// <summary>The switch for the start with Windows, and what it means.</summary>
        void Start(Graphics g, float y)
        {
            var box = new RectangleF(Pad, y, W - 2 * Pad, 116);
            bool on = Clickable(g, box, 16, Switch);
            Fill(g, box, 16, on ? CardOver : Card);
            Outline(g, box, 16, Edge);
            Write(g, "Start with Albion", box.X + 18, box.Y + 14, 16, Bright, true);
            var knob = new RectangleF(box.Right - 60, box.Y + 14, 42, 24);
            Fill(g, knob, 11.9f, autostart ? Accent : Edge);
            Dot(g, autostart ? knob.Right - 12 : knob.X + 12, knob.Y + 12, 8.5f, autostart ? OnAccent : Muted);
            Lines(g, autostartFailed ? "Windows did not allow it. Try again, or look whether a virus scanner stopped it."
                : "Always there when you play. It waits next to the clock, listens to nothing until Albion runs and does not slow the game down. Turn it off here any time.", box.X + 18, box.Y + 45, box.Width - 36, 13, autostartFailed ? Warn : Muted);
        }
        void Switch()
        {
            if (switching) return;
            switching = true;
            bool want = autostart = !autostart;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                bool done = Autostart.Set(want);
                Later(() =>
                {
                    switching = false;
                    autostartFailed = !done;
                    autostart = Autostart.On;
                });
            });
        }

        /// <summary>A newer version and the button for it; false when there is none.</summary>
        bool Newer(Graphics g, float y)
        {
            if (update == null) return false;
            var box = new RectangleF(Pad, y, W - 2 * Pad, 74);
            Outline(g, box, 16, Accent);
            Write(g, "Version " + update.Version + " is here", box.X + 18, box.Y + 15, 16, Bright, true);
            Lines(g, updateSays ?? (updating ? "Loading" : "Takes a few seconds."), box.X + 18, box.Y + 39, box.Width - 150, 13, updateSays != null ? Warn : Muted);
            if (!updating) Button(g, "Update", new RectangleF(box.Right - 110, box.Y + 16, 94, 42), true, Renew);
            return true;
        }
        void Renew()
        {
            updating = true;
            updateSays = null;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                string wrong = update.Install(Application.ExecutablePath);
                Later(() =>
                {
                    if (wrong == null && update.Start(Application.ExecutablePath, Program.Updated)) Quit();
                    else
                    {
                        updating = false;
                        updateSays = wrong ?? "That did not work. Load it from the website.";
                    }
                });
            });
        }
        /// <summary>Asks the website now and every six hours; without an answer again after ten minutes.</summary>
        public void LookForUpdates()
        {
            new Thread(() =>
            {
                while (true)
                {
                    bool answered = false;
                    try
                    {
                        NewVersion found = NewVersion.Look(Program.Version);
                        answered = true;
                        if (found != null) Later(() => Found(found));
                    }
                    catch (System.Net.WebException) { }
                    Thread.Sleep(answered ? TimeSpan.FromHours(6) : TimeSpan.FromMinutes(10));
                }
            }) { IsBackground = true }.Start();
        }
        internal void Found(NewVersion found)
        {
            if (updating) return;
            if ((update == null || update.Version < found.Version) && !Seen) tray.ShowBalloonTip(5000, Text, "Version " + found.Version + " is here. Click to update.", ToolTipIcon.None);
            update = found;
        }

        void Islands(Graphics g)
        {
            Title(g, "Islands", "Your island fills itself while you play.", () => Go(View.Home));
            bool page = now.Pages > 0, game = now.Game != "" && !Changed && now.Listening, mine = game && now.Game == "mine";
            string server = now.Region != null && Servers.ContainsKey(now.Region) ? Servers[now.Region] : "Albion";
            float y = 252;
            Step(g, y, page, !page, "Website", page ? "Connected" : "Open the Islands page and connect");
            Join(g, y, page && game);
            Step(g, y + 76, game, page && !game, "Albion", !now.Listening ? "Close it and start it as administrator" : Changed ? "The game was updated, get the new version" : game ? "Found, " + server : "Start the game, or change the zone once");
            Join(g, y + 76, mine);
            Step(g, y + 152, mine, page && game && !mine, "Your island", mine ? "Reading. Walk around and open your chests" : now.Game == "other" ? "This is not your own: nothing is read" : "Go there in the game");
            if (!Newer(g, 474)) Button(g, Changed ? "Get the new version" : "Open my island", new RectangleF(Pad, 484, W - 2 * Pad, 50), true, () => Browse(site + "/islands"));
            Foot(g);
        }
        void Title(Graphics g, string title, string text, Action back)
        {
            Hero(g, 210);
            if (back != null)
            {
                var at = new RectangleF(16, 10, 34, 30);
                using (var pen = new Pen(Clickable(g, at, 8, back) ? Bright : Muted, 1.8f)) g.DrawLines(pen, new[] { new PointF(at.X + 20, at.Y + 8), new PointF(at.X + 13, at.Y + 15), new PointF(at.X + 20, at.Y + 22) });
            }
            Write(g, title, Pad, 150, 30, Bright, true);
            Write(g, text, Pad, 194, 15, Muted);
        }
        void Step(Graphics g, float y, bool done, bool next, string title, string text)
        {
            const float X = Pad + 14;
            if (next)
            {
                float t = (Environment.TickCount & int.MaxValue) % 1800 / 1800f;
                Dot(g, X, y + 20, 14 + 8 * t, Color.FromArgb((int)(70 * (1 - t)), Accent));
            }
            Dot(g, X, y + 20, 14, done ? Accent : Card);
            if (!done) using (var pen = new Pen(next ? Accent : Edge, 1.5f)) g.DrawEllipse(pen, X - 14, y + 6, 28, 28);
            else using (var pen = new Pen(OnAccent, 2.2f)) g.DrawLines(pen, new[] { new PointF(X - 5, y + 20), new PointF(X - 1, y + 24), new PointF(X + 6, y + 16) });
            Write(g, title, Pad + 46, y, 17, done || next ? Bright : Muted, true);
            Write(g, text, Pad + 46, y + 23, 14, done ? Accent : Muted);
        }
        /// <summary>The line down to the next step; what comes in runs along it.</summary>
        static void Join(Graphics g, float y, bool lit)
        {
            const float X = Pad + 14;
            using (var pen = new Pen(lit ? Color.FromArgb(90, Accent) : Edge, 2)) g.DrawLine(pen, X, y + 40, X, y + 76);
            if (lit) Dot(g, X, y + 76 - 36 * ((Environment.TickCount & int.MaxValue) % 1100 / 1100f), 3, Accent);
        }

        void Ask(Graphics g, string origin)
        {
            Title(g, "May it read along?", "A page wants to show your island.", null);
            var box = new RectangleF(Pad, 244, W - 2 * Pad, 58);
            Fill(g, box, 14, Card);
            Outline(g, box, 14, Accent);
            Write(g, origin.Replace("https://", ""), box.X + 18, box.Y + 18, 16, Bright, true);
            float y = Lines(g, "It gets the buildings, plants, animals, laborers and opened chests of your own island, and your silver. No chat, no names, no other players.", Pad, 326, W - 2 * Pad, 15, Muted);
            Lines(g, "It ends when you quit this program.", Pad, y + 12, W - 2 * Pad, 15, Muted);
            Button(g, "Allow", new RectangleF(Pad, 446, W - 2 * Pad, 50), true, () => Answer(true));
            Button(g, "Not now", new RectangleF(Pad, 508, W - 2 * Pad, 50), false, () => Answer(false));
            Link(g, "What exactly is read", Pad, H - 46, () => Browse(site + "/legal#reader"));
        }

        // ---- mouse and keys

        void Go(View view)
        {
            Current = view;
            over = chosen = -1;
            Invalidate();
        }
        int At(Point p)
        {
            return spots.FindIndex(s => s.At.Contains(p.X / scale, p.Y / scale));
        }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (grip.HasValue)
            {
                Location = new Point(Left + e.X - grip.Value.X, Top + e.Y - grip.Value.Y);
                return;
            }
            over = At(e.Location);
            Cursor = over >= 0 ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }
        protected override void OnMouseLeave(EventArgs e)
        {
            over = -1;
            Invalidate();
        }
        protected override void OnMouseDown(MouseEventArgs e)
        {
            chosen = -1;
            if (e.Button == MouseButtons.Left && At(e.Location) < 0) grip = e.Location;
        }
        protected override void OnMouseUp(MouseEventArgs e)
        {
            int i = grip.HasValue || e.Button != MouseButtons.Left ? -1 : At(e.Location);
            grip = null;
            if (i >= 0) spots[i].Do();
        }
        protected override bool ProcessDialogKey(Keys key)
        {
            if ((key & Keys.KeyCode) == Keys.Tab && spots.Count > 0)
            {
                bool back = (key & Keys.Shift) != 0;
                chosen = chosen < 0 ? (back ? spots.Count - 1 : 0) : (chosen + (back ? spots.Count - 1 : 1)) % spots.Count;
                Invalidate();
                return true;
            }
            if ((key == Keys.Enter || key == Keys.Space) && chosen >= 0 && chosen < spots.Count)
            {
                spots[chosen].Do();
                return true;
            }
            if (key == Keys.Escape && Current == View.Islands)
            {
                Go(View.Home);
                return true;
            }
            return base.ProcessDialogKey(key);
        }

        // ---- the program

        /// <summary>Through Explorer, so the browser does not get this program's administrator rights.</summary>
        static void Browse(string address)
        {
            using (Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + address + "\"") { UseShellExecute = false })) { }
        }
        /// <summary>From another thread; the window may be gone already.</summary>
        void Later(Action what)
        {
            try { BeginInvoke(what); }
            catch (InvalidOperationException) { }
        }
        /// <summary>The program was started a second time: this one comes to the front.</summary>
        public void Front()
        {
            Later(() =>
            {
                TopMost = true;
                Reopen();
                TopMost = false;
            });
        }

        protected override void SetVisibleCore(bool visible)
        {
            base.SetVisibleCore(visible && !quiet);
            quiet = false;
        }
        protected override void OnVisibleChanged(EventArgs e)
        {
            Seen = Visible;
            if (Seen)
            {
                clock.Interval = 60;
                if (Opened != null) Opened();
            }
            base.OnVisibleChanged(e);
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
                tray.ShowBalloonTip(3000, Text, "Still running here. Right-click to quit.", ToolTipIcon.None);
            }
            else tray.Visible = false;
            base.OnFormClosing(e);
        }

        // ---- the question before a page may read along

        static string AllowedFile
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BlackmarketReader", "allowed-pages.txt"); }
        }
        static string[] Allowed()
        {
            return File.Exists(AllowedFile) ? File.ReadAllLines(AllowedFile).Where(PageServer.IsOurs).ToArray() : new string[0];
        }
        /// <summary>Whether the player said yes to this page before.</summary>
        public bool Knows(string origin)
        {
            if (!Allowed().Contains(origin)) return false;
            site = origin;
            return true;
        }

        /// <summary>Asks the player and waits for the answer; called by the page's own thread.</summary>
        public bool MayRead(string origin)
        {
            lock (asking)
            {
                if (Knows(origin)) return true; // another tab was answered in the meantime
                DateTime no;
                if (refused.TryGetValue(origin, out no) && DateTime.UtcNow - no < TimeSpan.FromSeconds(3)) return false;
                var q = new Question { Origin = origin };
                BeginInvoke((Action)(() =>
                {
                    questions.Enqueue(q);
                    Go(View.Ask);
                    TopMost = true; // the browser is in front right now
                    Reopen();
                    TopMost = false;
                }));
                q.Done.WaitOne();
                if (!q.Yes)
                {
                    refused[origin] = DateTime.UtcNow;
                    return false;
                }
                Directory.CreateDirectory(Path.GetDirectoryName(AllowedFile));
                File.AppendAllText(AllowedFile, origin + Environment.NewLine);
                site = origin;
                return true;
            }
        }
        internal void Answer(bool yes)
        {
            Question q = questions.Dequeue();
            q.Yes = yes;
            Go(yes ? View.Islands : View.Home);
            q.Done.Set();
        }

#if TEST
        /// <summary>A picture of one view, for looking at it without starting the program.</summary>
        internal void Shoot(View view, Status status, string file)
        {
            if (view == View.Ask) questions.Enqueue(new Question { Origin = MainSite });
            Current = view;
            now = status;
            using (var b = new Bitmap(ClientSize.Width, ClientSize.Height))
            {
                DrawToBitmap(b, new Rectangle(Point.Empty, ClientSize));
                b.Save(file);
            }
            questions.Clear();
        }
        internal void End() { tray.Visible = false; }
#endif
    }
}
