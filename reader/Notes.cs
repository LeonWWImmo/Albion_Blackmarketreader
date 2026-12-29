// A small file on this PC about the last run, for finding out why something was not read: when the island
// came and went, and which kinds of messages the game sent there. Numbers and kinds only ("event 200: 0 number,
// 5 time"), never what is in them. Written new on every start, sent to nobody.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace IslandReader
{
    sealed class Notes
    {
        const int MaxLines = 1500;
        readonly string file;
        readonly HashSet<string> kinds = new HashSet<string>();
        int lines;

        public static string File_
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BlackmarketReader", "last-run.txt"); }
        }

        public Notes(string path)
        {
            file = path;
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                File.WriteAllText(file, "");
            }
            catch (IOException) { lines = MaxLines; }
            catch (UnauthorizedAccessException) { lines = MaxLines; }
        }

        public void Add(string text)
        {
            if (lines >= MaxLines) return;
            lines++;
            try { File.AppendAllText(file, DateTime.Now.ToString("HH:mm:ss.fff ") + text + Environment.NewLine); }
            catch (IOException) { lines = MaxLines; }
            catch (UnauthorizedAccessException) { lines = MaxLines; }
        }

        /// <summary>The first message of every kind, by what its fields are.</summary>
        public void Kind(Message m)
        {
            string text = m.Kind.ToString().ToLowerInvariant() + " " + m.Code + ": " + string.Join(", ", m.P.Where(p => p.Key < 252).OrderBy(p => p.Key).Select(p => p.Key + " " + What(p.Value)));
            if (lines < MaxLines && kinds.Add(text)) Add(text);
        }

        static string What(object value)
        {
            if (value == null) return "nothing";
            if (value is long) return Island.IsTime((long)value) ? "time" : "number";
            if (value is double) return "decimal";
            if (value is string) return "text";
            if (value is bool) return "yes/no";
            var bytes = value as byte[];
            if (bytes != null) return bytes.Length == 16 ? "id" : "bytes";
            var list = value as object[];
            return list == null ? "other" : "list of " + (list.Length == 0 ? "nothing" : What(list[0]));
        }
    }
}
