// Only in the test build: plays a recording ("t": time, "d": in or out, "x": the packet as hex, one JSON
// object a line) instead of listening, without a window and without administrator rights.
//   island-reader-test.exe <recording> [--speed 20] [--port 47655] [--print] [--wait]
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
        static readonly Regex Line = new Regex("^\\{\"t\": ?([0-9.]+), ?\"d\": ?\"(in|out)\".*\"x\": ?\"([0-9a-f]+)\"");

        public static int Run(string[] args)
        {
            double speed = double.Parse(Option(args, "--speed", "20"), CultureInfo.InvariantCulture);
            if (Array.IndexOf(args, "--print") >= 0)
            {
                var island = new Island(Console.WriteLine);
                Play(args[0], 0, (stream, b) => { island.Server("eu"); foreach (Message m in stream.Packet(b, 0, b.Length)) island.Take(m); });
                Console.WriteLine("--- known");
                foreach (string s in island.Known()) Console.WriteLine(s);
                return 0;
            }
            Program.Start(int.Parse(Option(args, "--port", "47655")), origin => true);
            Console.WriteLine("ready");
            Play(args[0], speed, (stream, b) => Program.Packet(stream, b, 0, b.Length, "eu"));
            Console.WriteLine("done");
            if (Array.IndexOf(args, "--wait") >= 0) Thread.Sleep(Timeout.Infinite);
            return 0;
        }

        static string Option(string[] args, string name, string otherwise)
        {
            int at = Array.IndexOf(args, name);
            return at >= 0 ? args[at + 1] : otherwise;
        }

        static void Play(string file, double speed, Action<PhotonStream, byte[]> packet)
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
                string x = m.Groups[3].Value;
                var b = new byte[x.Length / 2];
                for (int i = 0; i < b.Length; i++) b[i] = Convert.ToByte(x.Substring(i * 2, 2), 16);
                packet(streams[m.Groups[2].Value], b);
            }
        }
    }
}
#endif
