// Hands the island's facts to the open Blackmarket Reader page: a WebSocket on this PC only
// (127.0.0.1). Other websites are turned away, and the player is asked before the page gets anything.
// What a page sends is ignored.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace IslandReader
{
    sealed class PageServer : IDisposable
    {
        const int MaxPages = 8;
        /// <summary>What a page has to understand; it asks for the newer program when this is too low.</summary>
        const int Version = 2;
        static readonly string[] Pages =
        {
            "https://blackmarketreader.com", "https://www.blackmarketreader.com",
            // for trying it out on the developer's own PC; take these out once Islands is live
            "http://localhost:5199", "http://localhost:5173", "http://localhost:4173", "http://127.0.0.1:5199", "http://127.0.0.1:5173", "http://127.0.0.1:4173"
        };
        public static bool IsOurs(string origin) { return Pages.Contains(origin); }

        sealed class Page
        {
            public TcpClient Client;
            public Stream Stream;
        }

        readonly TcpListener listener;
        readonly int port;
        readonly Func<string, bool> allowed, ask;
        readonly Func<IEnumerable<string>> known;
        readonly List<Page> pages = new List<Page>();
        readonly object gate;
        int waiting;

        /// <summary>
        /// `knows` says whether the player allowed a page before, `mayRead` asks; `everything` is what a new page gets first. `sharedLock`
        /// is held while facts change and are sent, so a new page misses none and gets none twice.
        /// </summary>
        public PageServer(int number, object sharedLock, Func<string, bool> knows, Func<string, bool> mayRead, Func<IEnumerable<string>> everything)
        {
            gate = sharedLock;
            port = number;
            allowed = knows;
            ask = mayRead;
            known = everything;
            listener = new TcpListener(IPAddress.Loopback, port) { ExclusiveAddressUse = true };
            listener.Start();
            new Thread(Accept) { IsBackground = true }.Start();
        }

        public int Count { get { lock (gate) return pages.Count; } }

        void Accept()
        {
            try
            {
                while (true)
                {
                    TcpClient client = listener.AcceptTcpClient();
                    if (Interlocked.Increment(ref waiting) > MaxPages * 2)
                    {
                        Interlocked.Decrement(ref waiting);
                        client.Close();
                        continue;
                    }
                    new Thread(() => { try { Serve(client); } finally { Interlocked.Decrement(ref waiting); } }) { IsBackground = true }.Start();
                }
            }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
        }

        void Serve(TcpClient client)
        {
            Page page = null;
            try
            {
                client.NoDelay = true;
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 5000;
                NetworkStream stream = client.GetStream();
                Dictionary<string, string> head = Head(stream);
                string key = Refuse(head) ? null : head["sec-websocket-key"];
                if (key == null)
                {
                    Write(stream, "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    return;
                }
                string accept;
                using (var sha = SHA1.Create()) accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                Write(stream, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                // one of our own pages: it hears that the program is here, and everything else only after a yes
                string origin = head["origin"];
                var visitor = new Page { Client = client, Stream = stream };
                bool before = allowed(origin);
                Frame(visitor, "{\"e\":\"app\",\"v\":" + Version + ",\"ask\":" + (before ? "false" : "true") + "}");
                if (!before)
                {
                    bool yes = ask(origin);
                    Frame(visitor, yes ? "{\"e\":\"ok\"}" : "{\"e\":\"no\"}");
                    if (!yes) return;
                }
                page = visitor;
                lock (gate)
                {
                    if (pages.Count >= MaxPages) return;
                    foreach (string line in known()) Frame(page, line);
                    pages.Add(page);
                }
                client.ReceiveTimeout = 0;
                WaitForEnd(stream);
            }
            catch (IOException) { }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            finally
            {
                if (page != null) lock (gate) pages.Remove(page);
                client.Close();
            }
        }

        bool Refuse(Dictionary<string, string> head)
        {
            string host, origin, key;
            if (head == null || !head.TryGetValue("host", out host) || !head.TryGetValue("origin", out origin) || !head.TryGetValue("sec-websocket-key", out key)) return true;
            return !(host == "127.0.0.1:" + port || host == "localhost:" + port) || !IsOurs(origin) || key.Length > 64;
        }

        /// <summary>The request's header fields, null when it is no plain GET.</summary>
        static Dictionary<string, string> Head(Stream stream)
        {
            var text = new StringBuilder();
            while (text.Length < 8192)
            {
                int c = stream.ReadByte();
                if (c < 0) return null;
                text.Append((char)c);
                if (c == '\n' && text.ToString(Math.Max(0, text.Length - 4), Math.Min(4, text.Length)) == "\r\n\r\n")
                {
                    string[] lines = text.ToString().Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
                    if (!lines[0].StartsWith("GET /")) return null;
                    var fields = new Dictionary<string, string>();
                    foreach (string line in lines.Skip(1))
                    {
                        int at = line.IndexOf(':');
                        if (at > 0) fields[line.Substring(0, at).Trim().ToLowerInvariant()] = line.Substring(at + 1).Trim();
                    }
                    return fields;
                }
            }
            return null;
        }

        /// <summary>Reads and drops what the page sends until it closes the connection.</summary>
        static void WaitForEnd(Stream stream)
        {
            var b = new byte[1024];
            while (true)
            {
                int n = stream.Read(b, 0, b.Length);
                if (n <= 0 || (b[0] & 15) == 8) return; // 8 = the page says goodbye
            }
        }

        public void Send(string line)
        {
            lock (gate)
                foreach (Page p in pages.ToList())
                    try { Frame(p, line); }
                    catch (Exception e)
                    {
                        if (!(e is IOException || e is ObjectDisposedException || e is SocketException)) throw;
                        pages.Remove(p);
                        p.Client.Close();
                    }
        }

        /// <summary>One text message. The caller holds the lock.</summary>
        static void Frame(Page p, string line)
        {
            byte[] text = Encoding.UTF8.GetBytes(line);
            var b = new List<byte>(text.Length + 10) { 0x81 };
            if (text.Length < 126) b.Add((byte)text.Length);
            else if (text.Length < 65536) b.AddRange(new[] { (byte)126, (byte)(text.Length >> 8), (byte)text.Length });
            else
            {
                b.Add(127);
                for (int i = 7; i >= 0; i--) b.Add((byte)((long)text.Length >> (8 * i)));
            }
            b.AddRange(text);
            p.Stream.Write(b.ToArray(), 0, b.Count);
        }

        static void Write(Stream s, string text)
        {
            byte[] b = Encoding.ASCII.GetBytes(text);
            s.Write(b, 0, b.Length);
        }

        public void Dispose()
        {
            listener.Stop();
            lock (gate) foreach (Page p in pages.ToList()) p.Client.Close();
        }
    }
}
