// Listens to the UDP packets between this PC and Albion's servers (ports 5055 and 5056), the way the
// Albion Data Client does. Started by Windows ("Start with Albion") it listens to nothing until the game runs. Windows hands out copies of the packets: nothing is changed, held back or sent.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Threading;

namespace IslandReader
{
    sealed class Capture : IDisposable
    {
        /// <summary>A packet: buffer, start and length of the UDP payload, whether it came in, the server's region.</summary>
        public delegate void PacketHandler(byte[] buffer, int start, int length, bool incoming, string region);

        readonly PacketHandler onPacket;
        /// <summary>Whether to listen although the game does not run.</summary>
        readonly Func<bool> always;
        readonly Dictionary<string, Socket> sockets = new Dictionary<string, Socket>();
        readonly Timer look;
        bool closed;
        /// <summary>Nothing to listen to: Albion does not run.</summary>
        public volatile bool Resting;

        public Capture(PacketHandler handler, Func<bool> evenWithoutGame)
        {
            always = evenWithoutGame;
            Resting = !always();
            onPacket = handler;
            look = new Timer(_ => Follow(), null, 0, 15000); // a VPN or another network may come and go
        }

        public int Count { get { lock (sockets) return sockets.Count; } }

        /// <summary>Looks right now instead of at the next turn.</summary>
        public void Look() { look.Change(0, 15000); }

        /// <summary>Only the names of what runs are looked at.</summary>
        static bool GameRuns()
        {
            bool found = false;
            foreach (Process p in Process.GetProcesses())
                using (p)
                    try { found |= p.ProcessName.StartsWith("Albion", StringComparison.OrdinalIgnoreCase); }
                    catch (InvalidOperationException) { } // ended in the meantime
            return found;
        }

        void Follow()
        {
            if (!always() && !GameRuns())
            {
                Resting = true;
                lock (sockets) foreach (Socket s in sockets.Values) s.Close();
                return;
            }
            var now = NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
                .SelectMany(n => n.GetIPProperties().UnicastAddresses)
                .Select(a => a.Address)
                .Where(a => a.AddressFamily == AddressFamily.InterNetwork);
            foreach (IPAddress address in now)
                lock (sockets)
                {
                    if (closed || sockets.ContainsKey(address.ToString())) continue;
                    var socket = new Socket(AddressFamily.InterNetwork, SocketType.Raw, ProtocolType.IP);
                    try
                    {
                        socket.Bind(new IPEndPoint(address, 0));
                        socket.ReceiveBufferSize = 1 << 21;
                        socket.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.HeaderIncluded, true);
                        socket.IOControl(IOControlCode.ReceiveAll, new byte[] { 1, 0, 0, 0 }, new byte[4]);
                    }
                    catch (SocketException)
                    {
                        socket.Close(); // this one cannot be listened to; tried again later
                        continue;
                    }
                    sockets[address.ToString()] = socket;
                    new Thread(() => Listen(address.ToString(), socket)) { IsBackground = true }.Start();
                }
            Resting = false;
        }

        void Listen(string name, Socket socket)
        {
            var buffer = new byte[65536];
            try
            {
                while (true) Ip(buffer, socket.Receive(buffer));
            }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            lock (sockets) if (sockets.ContainsKey(name) && sockets[name] == socket) sockets.Remove(name);
            socket.Close();
        }

        /// <summary>Takes the game's UDP packets out of everything that passes; the rest is dropped at once.</summary>
        void Ip(byte[] b, int length)
        {
            if (length < 28 || b[0] >> 4 != 4 || b[9] != 17) return;
            int udp = (b[0] & 15) * 4;
            if ((b[6] & 0x3F) != 0 || b[7] != 0 || udp + 8 > length) return; // split packets: the game sends none
            int from = b[udp] << 8 | b[udp + 1], to = b[udp + 2] << 8 | b[udp + 3];
            bool incoming = from == 5055 || from == 5056;
            if (!incoming && to != 5055 && to != 5056) return;
            string region = Region(b, incoming ? 12 : 16);
            int size = Math.Min(length - udp, b[udp + 4] << 8 | b[udp + 5]) - 8;
            if (region != null && size > 0) onPacket(b, udp + 8, size, incoming, region);
        }

        /// <summary>Which of Albion's servers an address belongs to, null for anything else.</summary>
        static string Region(byte[] b, int at)
        {
            if (b[at] == 193 && b[at + 1] == 169 && b[at + 2] == 238) return "eu";
            if (b[at] == 5 && b[at + 1] == 188 && b[at + 2] == 125) return "us";
            if (b[at] == 85 && b[at + 1] == 234 && b[at + 2] == 70) return "us"; // since November 2026
            if (b[at] == 5 && b[at + 1] == 45 && b[at + 2] == 187) return "asia";
            return null;
        }

        public void Dispose()
        {
            look.Dispose();
            lock (sockets)
            {
                closed = true;
                foreach (Socket s in sockets.Values) s.Close();
            }
        }
    }
}
