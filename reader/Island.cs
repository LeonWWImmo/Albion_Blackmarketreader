// Picks the facts about the player's own island out of the game's messages and forgets the rest.
// What leaves this class is all the page ever gets: buildings, plants, animals, laborers and chests of
// the island the player owns and stands on, and the player's own focus, silver and gold. No names of players, no chat, no positions of anybody.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace IslandReader
{
    sealed class Island
    {
        const string Prefix = "@ISLAND@";
        // message numbers of the game
        internal const int OpJoin = 2;
        const int OpChangeZone = 41, OpHarvest = 73;
        const int EvItemFirst = 30, EvItemLast = 36, EvMoney = 81, EvPutItem = 26, EvDropItem = 27, EvObject = 45,
            EvLaborer = 56, EvLaborerJob = 57, EvChest = 99, EvHouses = 192, EvGrowth = 200, EvTravelPoint = 213, EvTabs = 413;

        static readonly Regex Wanted = new Regex(
            @"^(T\d_PLAYERHOUSE\w*|T1_(FARMHOUSE|HERBGARDEN|PASTURE|KENNEL|MILL)|T\d_(BUTCHER|COOK|ALCHEMIST|STABLE|SMELTER|CARPENTERSWORKSHOP|TANNERY|WEAVINGMILL)|T\d_FARM_\w+|T\d_LABOURER_\w+|\w*FURNITUREITEM\w*_CHEST\w*|\w*BANK_ISLAND|FARMING_MERCHANT)$");
        static readonly Regex Growing = new Regex(@"^T\d_FARM_");
        static readonly Regex Journal = new Regex(@"^T\d_JOURNAL_\w+$");
        static readonly Regex ItemId = new Regex(@"^[A-Z0-9_@]{2,80}$");

        sealed class Thing { public string Type; public double X, Z; }
        sealed class Item { public long Index, Amount; }
        sealed class Chest { public long Object; public string Tab; public long[] Slots; public string Last; }

        readonly Action<string> send;
        string server;
        string place, map, owner, me;
        bool mine;
        int quiet;
        bool changed;
        /// <summary>A building was understood since the program started: the numbers of the messages are right.</summary>
        bool understood;
        string houses, travelPoint, focus, money;
        /// <summary>The number the player has in the messages, and the gold they came with.</summary>
        long self, gold;
        readonly Dictionary<long, Thing> things = new Dictionary<long, Thing>();
        readonly Dictionary<long, string> growth = new Dictionary<long, string>();
        readonly Dictionary<long, string> laborers = new Dictionary<long, string>();
        readonly Dictionary<long, string> journals = new Dictionary<long, string>();
        readonly Dictionary<long, SortedDictionary<int, long>> jobs = new Dictionary<long, SortedDictionary<int, long>>();
        readonly Dictionary<long, string> tabs = new Dictionary<long, string>();
        readonly Dictionary<long, Item> items = new Dictionary<long, Item>();
        readonly Dictionary<string, Chest> chests = new Dictionary<string, Chest>();
        readonly Dictionary<long, long> harvests = new Dictionary<long, long>();

        readonly Notes notes;

        /// <summary>`output` gets every fact as one line of JSON; `diary` may be null.</summary>
        public Island(Action<string> output, Notes diary = null)
        {
            send = output;
            notes = diary;
        }
        void Note(string text) { if (notes != null) notes.Add(text); }

        /// <summary>For the window: "" (no game yet), "game", "mine", "other", or "changed" (a game update renumbered the messages).</summary>
        public string State { get { return changed ? "changed" : map != null && me != null ? (mine ? "mine" : "other") : server != null ? "game" : ""; } }

        /// <summary>The server the player is on: eu, us or asia; null before the game was seen.</summary>
        public string Region { get { return server; } }

        public void Server(string name)
        {
            if (name == server) return;
            server = name;
            Note("server " + name);
            Leave();
            send(Hello());
        }

        string Hello() { return "{\"e\":\"hello\",\"v\":1,\"server\":" + Json(server) + "}"; }

        /// <summary>Everything known about the island right now, for a page that just connected.</summary>
        public IEnumerable<string> Known()
        {
            yield return Hello();
            if (changed) yield return Changed;
            if (map == null || me == null) yield break;
            yield return Arrival();
            if (!mine) yield break;
            if (houses != null) yield return houses;
            if (travelPoint != null) yield return travelPoint;
            if (focus != null) yield return focus;
            if (money != null) yield return money;
            foreach (var t in things) yield return ObjectFact(t.Key, t.Value);
            foreach (string line in growth.Values.Concat(laborers.Values).Concat(tabs.Values)) yield return line;
            foreach (Chest c in chests.Values) if (c.Last != null) yield return c.Last;
        }

        string Arrival()
        {
            if (!mine) return "{\"e\":\"island\",\"mine\":false,\"guild\":" + (map.StartsWith("ISLAND-GUILD") ? "true" : "false") + "}";
            return "{\"e\":\"island\",\"mine\":true,\"map\":" + Json(map) + ",\"who\":" + Json(ShortCode(me)) + "}";
        }

        /// <summary>Tells the player's characters apart without passing on their names.</summary>
        static string ShortCode(string name)
        {
            using (var sha = SHA256.Create())
                return Hex(sha.ComputeHash(Encoding.UTF8.GetBytes("bmr-island-reader:" + name)), 0, 6);
        }

        void Leave()
        {
            bool was = map != null;
            if (was) Note("the island is over");
            place = map = owner = houses = travelPoint = focus = money = null;
            self = -1;
            mine = false;
            things.Clear();
            growth.Clear();
            laborers.Clear();
            jobs.Clear();
            journals.Clear();
            tabs.Clear();
            items.Clear();
            chests.Clear();
            harvests.Clear();
            if (was) send("{\"e\":\"leave\"}");
        }

        public void Take(Message m)
        {
            if (m.Kind == Kind.Response && m.Result == 0)
            {
                Watch(m);
                if (m.Code == OpChangeZone) ChangeZone(m);
                else if (m.Code == OpJoin) Join(m);
                else if (m.Code == OpHarvest && map != null) Harvested(m);
            }
            if (map == null) return;
            if (mine && notes != null) notes.Kind(m);
            if (m.Kind == Kind.Request && m.Code == OpHarvest) harvests[m.Num(255, -1)] = m.Num(0, -1);
            if (m.Kind == Kind.Event) Event(m);
            if (mine && things.Count == 0 && m.Kind == Kind.Event && ++quiet == Silence) Renumbered();
        }

        // ---- a game update may give the messages new numbers: then say so instead of showing nothing

        const string Changed = "{\"e\":\"changed\"}";
        /// <summary>So many events on the own island without a single building: they have other numbers now.</summary>
        const int Silence = 400;

        /// <summary>The answer to a zone change to an island is known by what is in it, whatever its number.</summary>
        void Watch(Message m)
        {
            string place = m.Text(0), zone = m.Text(1);
            if (m.Code != OpChangeZone && place != null && place.StartsWith(Prefix) && zone != null && zone.StartsWith("ISLAND-")) Renumbered();
        }
        void Renumbered()
        {
            if (changed || understood) return;
            changed = true;
            Note("the messages have other numbers");
            send(Changed);
        }

        void ChangeZone(Message m)
        {
            string to = m.Text(0);
            if (map != null && to == place)
            {
                Note("told again to go where the player is");
                return;
            }
            Leave();
            if (to == null || !to.StartsWith(Prefix) || m.Text(1) == null) return;
            me = null; // comes with the join that follows
            place = to;
            Note("on the way to an island");
            map = m.Text(1);
            owner = m.Text(2);
        }

        void Join(Message m)
        {
            string at = m.Text(8), name = m.Text(2);
            if (map != null && (at == null || !at.StartsWith(Prefix))) Leave();
            if (string.IsNullOrEmpty(name)) return;
            me = name;
            if (map == null) return;
            mine = name == owner && map.StartsWith("ISLAND-PLAYER");
            quiet = 0;
            Note(mine ? "on the own island" : "on another island");
            if (mine && m.Get(27) is double && m.Get(28) is double) focus = "{\"e\":\"focus\",\"now\":" + D(Math.Round((double)m.Get(27))) + ",\"max\":" + D(Math.Round((double)m.Get(28))) + "}";
            self = m.Num(0, -1);
            if (mine && m.Get(33) is long) Money(m.Num(33), gold = m.Num(34, 0));
            if (mine) foreach (string line in Known()) send(line);
            else
            {
                send(Arrival());
                things.Clear();
            }
        }

        /// <summary>The game counts money in ten thousandths.</summary>
        bool Money(long silver, long goldNow)
        {
            string line = "{\"e\":\"money\",\"silver\":" + N(silver / 10000) + ",\"gold\":" + N(goldNow / 10000) + "}";
            if (line == money) return false;
            money = line;
            return true;
        }

        void Tell(string line) { if (mine) send(line); }

        void Event(Message m)
        {
            if (me != null && !mine) return; // somebody else's island: nothing is read
            long id = m.Num(0, -1);
            if (m.Code >= EvItemFirst && m.Code <= EvItemLast)
            {
                if (id < 0 || !(m.Get(1) is long)) return;
                items[id] = new Item { Index = m.Num(1), Amount = m.Num(2, 1) };
                foreach (Chest c in chests.Values) if (Array.IndexOf(c.Slots, id) >= 0) Contents(c); // a stack grew or shrank
                return;
            }
            switch (m.Code)
            {
                case EvObject: Object(id, m); break;
                case EvHouses: houses = Positions(m.List(0)); if (houses != null) Tell(houses); break;
                case EvTravelPoint: TravelPoint(m); break;
                case EvGrowth:
                    if (!things.ContainsKey(id)) break;
                    Tell(growth[id] = "{\"e\":\"grow\",\"id\":" + N(id) + ",\"at\":" + N(Millis(m.Num(5))) + ",\"done\":" + N(m.Num(4) / 10) + "}");
                    break;
                case EvLaborer: case EvLaborerJob: Laborer(id, m); break;
                case EvTabs: Tabs(id, m); break;
                case EvChest: Opened(id, m); break;
                case EvMoney: if (mine && id == self && m.Get(1) is long && Money(m.Num(1), gold)) Tell(money); break;
                case EvPutItem: Moved(id, Guid(m.Bytes(2)), (int)m.Num(1)); break;
                case EvDropItem: Moved(id, null, 0); break;
            }
        }

        void Object(long id, Message m)
        {
            string type = m.Text(3);
            object[] at = m.List(4);
            if (type == null || at == null || at.Length < 2 || !Wanted.IsMatch(type)) return;
            var thing = new Thing { Type = type, X = Message.Real(at[0]), Z = Message.Real(at[1]) };
            Thing old;
            if (things.TryGetValue(id, out old) && old.Type == type && old.X == thing.X && old.Z == thing.Z) return;
            // something new on the same place took the old one's: replanted, grown up, rebuilt
            foreach (long gone in things.Where(t => t.Key != id && t.Value.X == thing.X && t.Value.Z == thing.Z && Growing.IsMatch(t.Value.Type) == Growing.IsMatch(type)).Select(t => t.Key).ToList()) Remove(gone);
            things[id] = thing;
            if (mine) understood = true;
            Tell(ObjectFact(id, thing));
        }

        void Remove(long id)
        {
            things.Remove(id);
            growth.Remove(id);
            laborers.Remove(id);
            jobs.Remove(id);
            journals.Remove(id);
            Tell("{\"e\":\"gone\",\"id\":" + N(id) + "}");
        }

        static string ObjectFact(long id, Thing t)
        {
            return "{\"e\":\"obj\",\"id\":" + N(id) + ",\"type\":" + Json(t.Type) + ",\"x\":" + D(t.X) + ",\"z\":" + D(t.Z) + "}";
        }

        void TravelPoint(Message m)
        {
            object[] at = m.List(1);
            if (at == null || at.Length < 2 || m.Text(3) != "FASTTRAVEL_POINT_ISLAND") return;
            string line = "{\"e\":\"point\",\"x\":" + D(Message.Real(at[0])) + ",\"z\":" + D(Message.Real(at[1])) + "}";
            if (line == travelPoint) return;
            Tell(travelPoint = line);
        }

        static string Positions(object[] all)
        {
            return all == null ? null : "{\"e\":\"houses\",\"at\":[" + string.Join(",", all.Select(x => D(Message.Real(x)))) + "]}";
        }

        /// <summary>The page works out when the laborer is back; this only passes on the times.</summary>
        void Laborer(long id, Message m)
        {
            if (!things.ContainsKey(id)) return;
            SortedDictionary<int, long> known;
            if (!jobs.TryGetValue(id, out known)) jobs[id] = known = new SortedDictionary<int, long>();
            // what the laborer says and what its job says come as two messages: one does not wipe out the other
            int from = m.Code == EvLaborerJob ? 1000 : 0;
            foreach (int old in known.Keys.Where(k => k / 1000 * 1000 == from).ToList()) known.Remove(old);
            foreach (var p in m.P) if (p.Value is long && Millis((long)p.Value) > 0) known[from + p.Key] = Millis((long)p.Value);
            var times = known.Select(p => "\"" + p.Key + "\":" + N(p.Value));
            string journal = m.P.Values.OfType<string>().FirstOrDefault(s => Journal.IsMatch(s));
            if (journal != null || from == 0) journals[id] = journal;
            else journals.TryGetValue(id, out journal);
            Tell(laborers[id] = "{\"e\":\"lab\",\"id\":" + N(id) + ",\"t\":{" + string.Join(",", times) + "},\"j\":" + Json(journal) + "}");
        }

        void Harvested(Message m)
        {
            long call = m.Num(255, -1), id;
            if (!harvests.TryGetValue(call, out id)) return;
            harvests.Remove(call);
            object[] names = m.List(0);
            byte[] counts = m.Bytes(1);
            if (names == null || !things.ContainsKey(id)) return;
            var got = names.Select((n, i) => new { Id = n as string, N = counts != null && i < counts.Length ? counts[i] : 1 })
                .Where(x => x.Id != null && ItemId.IsMatch(x.Id)).Select(x => "[" + Json(x.Id) + "," + N(x.N) + "]");
            Tell("{\"e\":\"harvest\",\"id\":" + N(id) + ",\"items\":[" + string.Join(",", got) + "]}");
            Remove(id);
        }

        // ---- chests

        void Tabs(long id, Message m)
        {
            byte[] ids = m.Bytes(2);
            object[] names = m.List(3);
            if (ids == null || names == null || ids.Length != names.Length * 16) return;
            Tell(tabs[id] = "{\"e\":\"tabs\",\"id\":" + N(id) + ",\"tabs\":[" + string.Join(",", names.Select((n, i) => "[" + Json(Hex(ids, i * 16, 8)) + "," + Json(n as string) + "]")) + "]}");
        }

        void Opened(long id, Message m)
        {
            string box = Guid(m.Bytes(1)), tab = Guid(m.Bytes(2));
            object[] slots = m.List(3);
            if (box == null || slots == null || !things.ContainsKey(id)) return;
            Chest c = chests[box] = new Chest { Object = id, Tab = tab, Slots = slots.Select(x => Message.Whole(x, 0)).ToArray() };
            Contents(c);
        }

        /// <summary>An item was put into a box (or taken out of the game: box null).</summary>
        void Moved(long item, string box, int slot)
        {
            foreach (var c in chests)
            {
                int at = Array.IndexOf(c.Value.Slots, item);
                bool into = c.Key == box && slot >= 0 && slot < c.Value.Slots.Length;
                if (item <= 0 || at < 0 && !into) continue;
                if (at >= 0) c.Value.Slots[at] = 0;
                if (into) c.Value.Slots[slot] = item;
                Contents(c.Value);
            }
        }

        void Contents(Chest c)
        {
            var sum = new SortedDictionary<long, long>();
            foreach (long slot in c.Slots)
            {
                Item item;
                if (slot == 0 || !items.TryGetValue(slot, out item)) continue;
                long n;
                sum.TryGetValue(item.Index, out n);
                sum[item.Index] = n + item.Amount;
            }
            string line = "{\"e\":\"chest\",\"id\":" + N(c.Object) + ",\"tab\":" + Json(c.Tab) + ",\"items\":[" + string.Join(",", sum.Select(x => "[" + N(x.Key) + "," + N(x.Value) + "]")) + "]}";
            if (line == c.Last) return;
            Tell(c.Last = line);
        }

        // ---- writing

        /// <summary>The game's clock (.NET ticks, UTC) as milliseconds since 1970; 0 when it is no time.</summary>
        static long Millis(long ticks)
        {
            const long y1970 = 621355968000000000, y2015 = 635556672000000000, y2050 = 646602048000000000;
            return ticks > y2015 && ticks < y2050 ? (ticks - y1970) / 10000 : 0;
        }
        internal static bool IsTime(long ticks) { return Millis(ticks) > 0; }
        static string Guid(byte[] b) { return b != null && b.Length == 16 ? Hex(b, 0, 8) : null; }
        static string Hex(byte[] b, int at, int n) { return BitConverter.ToString(b, at, n).Replace("-", "").ToLowerInvariant(); }
        static string N(long v) { return v.ToString(CultureInfo.InvariantCulture); }
        static string D(double v) { return double.IsNaN(v) || double.IsInfinity(v) ? "0" : Math.Round(v, 2).ToString(CultureInfo.InvariantCulture); }
        internal static string Json(string text)
        {
            if (text == null) return "null";
            var s = new StringBuilder("\"");
            foreach (char c in text)
                if (c == '"' || c == '\\') s.Append('\\').Append(c);
                else if (c < ' ' || c > '~') s.Append("\\u").Append(((int)c).ToString("x4"));
                else s.Append(c);
            return s.Append('"').ToString();
        }
    }
}
