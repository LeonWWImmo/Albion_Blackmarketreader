// Decodes the game's messages (Photon, Protocol18) from UDP packets that already arrived on this PC.
// Read only: nothing here can build or send a packet.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace IslandReader
{
    enum Kind { Request, Response, Event }

    sealed class Message
    {
        public Kind Kind;
        public int Code = -1;
        public int Result;
        public Dictionary<byte, object> P;

        public object Get(byte key)
        {
            object value;
            return P.TryGetValue(key, out value) ? value : null;
        }
        public string Text(byte key) { return Get(key) as string; }
        public byte[] Bytes(byte key) { return Get(key) as byte[]; }
        /// <summary>A list; the game packs one of small numbers as bytes.</summary>
        public object[] List(byte key)
        {
            object value = Get(key);
            var bytes = value as byte[];
            return bytes != null ? Array.ConvertAll(bytes, b => (object)(long)b) : value as object[];
        }
        /// <summary>A whole number, or `missing` when the field is absent or something else.</summary>
        public long Num(byte key, long missing = 0) { return Whole(Get(key), missing); }

        public static long Whole(object value, long missing)
        {
            return value is long ? (long)value : missing;
        }
        public static double Real(object value)
        {
            return value is double ? (double)value : value is long ? (long)value : 0;
        }
    }

    /// <summary>One direction of the connection: puts split messages together and decodes them.</summary>
    sealed class PhotonStream
    {
        const int MaxMessage = 4 * 1024 * 1024;

        sealed class Parts
        {
            public byte[] Whole;
            public readonly HashSet<int> Seen = new HashSet<int>();
            public int Got;
        }
        /// <summary>By channel and number: every channel counts for itself.</summary>
        readonly Dictionary<long, Parts> parts = new Dictionary<long, Parts>();

        /// <summary>
        /// The commands seen last. A server that hears nothing back sends a command again, under the same number: read twice,
        /// "you go to your island" would throw away the island the player already stands on.
        /// </summary>
        const int Remembered = 8192;
        readonly HashSet<long> seen = new HashSet<long>();
        readonly Queue<long> order = new Queue<long>();
        bool Again(byte[] b, int at, int size)
        {
            // number and content: another connection counts from the start again
            ulong hash = 14695981039346656037;
            for (int i = at; i < at + size; i++)
                if (i != at + 2 && i != at + 3) hash = (hash ^ b[i]) * 1099511628211; // flags may differ
            if (!seen.Add((long)hash)) return true;
            order.Enqueue((long)hash);
            if (order.Count > Remembered) seen.Remove(order.Dequeue());
            return false;
        }

        public List<Message> Packet(byte[] b, int start, int length)
        {
            var found = new List<Message>();
            if (length < 12 || b[start + 2] == 1) return found; // too short, or encrypted: left alone
            int end = start + length, at = start + 12 + (b[start + 2] == 0xCC ? 4 : 0);
            for (int n = b[start + 3]; n > 0 && at + 12 <= end; n--)
            {
                int size = Int(b, at + 4);
                if (size < 12 || size > end - at) break;
                int body = at + 12, len = size - 12;
                switch (b[at])
                {
                    case 6: if (!Again(b, at, size)) Decode(b, body, len, found); break;
                    case 7: if (len > 4) Decode(b, body + 4, len - 4, found); break;
                    case 8: if (len >= 20 && !Again(b, at, size)) Part(b[at + 1], b, body, len, found); break;
                }
                at += size;
            }
            return found;
        }

        void Part(byte channel, byte[] b, int at, int len, List<Message> found)
        {
            long id = (long)channel << 32 | (uint)Int(b, at);
            int number = Int(b, at + 8), total = Int(b, at + 12), offset = Int(b, at + 16);
            at += 20;
            len -= 20;
            if (total <= 0 || total > MaxMessage || offset < 0 || offset > total - len) return;
            Parts p;
            if (!parts.TryGetValue(id, out p) || p.Whole.Length != total)
            {
                if (parts.Count > 200) parts.Clear();
                parts[id] = p = new Parts { Whole = new byte[total] };
            }
            if (!p.Seen.Add(number)) return;
            Buffer.BlockCopy(b, at, p.Whole, offset, len);
            p.Got += len;
            if (p.Got < total) return;
            parts.Remove(id);
            Decode(p.Whole, 0, total, found);
        }

        static void Decode(byte[] b, int at, int len, List<Message> found)
        {
            try
            {
                Message m = new Decoder(b, at, len).Message();
                if (m != null) found.Add(m);
            }
            catch (InvalidDataException) { } // not a message this program knows
        }

        static int Int(byte[] b, int at) { return b[at] << 24 | b[at + 1] << 16 | b[at + 2] << 8 | b[at + 3]; }
    }

    /// <summary>Whole numbers come out as long, decimals as double, lists as object[].</summary>
    sealed class Decoder
    {
        const int MaxDepth = 24;
        readonly byte[] b;
        readonly int end;
        int at;
        int depth;

        public Decoder(byte[] bytes, int start, int length)
        {
            b = bytes;
            at = start;
            end = start + length;
        }

        public Message Message()
        {
            Byte(); // signature
            int type = Byte();
            if ((type & 0x80) != 0) return null; // encrypted: left alone
            var m = new Message();
            if (type == 2) m.Kind = Kind.Request;
            else if (type == 3 || type == 7) m.Kind = Kind.Response;
            else if (type == 4) m.Kind = Kind.Event;
            else return null;
            Byte();
            if (m.Kind == Kind.Response)
            {
                m.Result = (short)Little(2);
                Any();
            }
            m.P = Fields();
            m.Code = (int)m.Num(m.Kind == Kind.Event ? (byte)252 : (byte)253, -1);
            return m;
        }

        Dictionary<byte, object> Fields()
        {
            var fields = new Dictionary<byte, object>();
            for (int n = Byte(); n > 0; n--)
            {
                byte key = Byte();
                fields[key] = Any();
            }
            return fields;
        }

        byte Byte()
        {
            if (at >= end) throw new InvalidDataException();
            return b[at++];
        }
        byte[] Take(int n)
        {
            if (n < 0 || n > end - at) throw new InvalidDataException();
            var part = new byte[n];
            Buffer.BlockCopy(b, at, part, 0, n);
            at += n;
            return part;
        }
        long Little(int bytes)
        {
            long v = 0;
            for (int i = 0; i < bytes; i++) v |= (long)Byte() << (8 * i);
            return v;
        }
        ulong Var()
        {
            ulong v = 0;
            for (int shift = 0; shift < 64; shift += 7)
            {
                byte x = Byte();
                v |= (ulong)(x & 0x7F) << shift;
                if (x < 0x80) return v;
            }
            throw new InvalidDataException();
        }
        long Signed()
        {
            ulong v = Var();
            return (long)(v >> 1) ^ -(long)(v & 1);
        }
        /// <summary>How many entries follow; every entry takes at least `bits` bits of what is left.</summary>
        int Count(int bits = 8)
        {
            ulong n = Var();
            if (n * (ulong)bits > (ulong)(end - at) * 8 + 7) throw new InvalidDataException();
            return (int)n;
        }

        object Any() { return Value(Byte()); }

        object Value(int type)
        {
            if (++depth > MaxDepth) throw new InvalidDataException();
            try { return Read(type); }
            finally { depth--; }
        }

        object[] Many(int n, Func<object> one)
        {
            var list = new object[n];
            for (int i = 0; i < n; i++) list[i] = one();
            return list;
        }

        object Read(int type)
        {
            if (type >= 128) return Take(Count());
            switch (type)
            {
                case 0: case 8: return null;
                case 27: return false;
                case 28: return true;
                case 29: case 30: case 31: case 34: return 0L;
                case 32: case 33: return 0.0;
                case 2: return Byte() != 0;
                case 3: return (long)Byte();
                case 4: return (long)(short)Little(2);
                case 5: return (double)BitConverter.ToSingle(Take(4), 0);
                case 6: return BitConverter.ToDouble(Take(8), 0);
                case 7: return Encoding.UTF8.GetString(Take(Count()));
                case 9: case 10: return Signed();
                case 11: case 15: return (long)Byte();
                case 12: case 16: return -(long)Byte();
                case 13: case 17: return Little(2);
                case 14: case 18: return -Little(2);
                case 19: Byte(); return Take(Count());
                case 20:
                {
                    int key = Byte(), value = Byte();
                    // two types may take no bytes at all: the entries are capped instead
                    ulong n = Var();
                    if (n > 100000) throw new InvalidDataException();
                    for (ulong i = 0; i < n; i++)
                    {
                        if (key == 0) Any(); else Value(key);
                        if (value == 0) Any(); else Value(value);
                    }
                    return null; // nothing the islands need is in one
                }
                case 21:
                    for (int n = Count(16); n > 0; n--) { Any(); Any(); }
                    return null;
                case 23: return Many(Count(), Any);
                case 26: Byte(); Fields(); return null;
                case 64:
                {
                    ulong n = Var();
                    if (n > 100000) throw new InvalidDataException();
                    int one = Byte();
                    return Many((int)n, () => Value(one));
                }
                case 66:
                {
                    int n = Count(1);
                    byte[] bits = Take((n + 7) / 8);
                    var list = new object[n];
                    for (int i = 0; i < n; i++) list[i] = (bits[i / 8] >> (i % 8) & 1) != 0;
                    return list;
                }
                case 67: return Take(Count());
                case 68: return Many(Count(16), () => Value(4));
                case 69: return Many(Count(32), () => Value(5));
                case 70: return Many(Count(64), () => Value(6));
                case 71: return Many(Count(), () => Value(7));
                case 73: case 74: return Many(Count(), () => (object)Signed());
                case 83:
                {
                    int n = Count();
                    Byte();
                    return Many(n, () => Take(Count()));
                }
                case 85: return Many(Count(), () => Value(21));
            }
            throw new InvalidDataException();
        }
    }
}
