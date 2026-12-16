using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

namespace AlbionProfitChecker.Services
{
    /// <summary>
    /// AODP throttled us again and again: the job stops here, asks nothing more and writes nothing,
    /// so the old data stays. Never catch this to carry on.
    /// </summary>
    public sealed class AodpStopException : Exception
    {
        public AodpStopException(string message) : base(message) { }
    }

    /// <summary>
    /// Keeps the sync inside the rules of the Albion Online Data Project (europe.albion-online-data.com/api-docs):
    /// at most 100 requests a minute and 300 in 5 minutes per IP address. We stay 20% below with a steady
    /// gap between requests. A 429 answer names the time we may ask again (RateLimit-Reset, Unix seconds);
    /// asking earlier gets the address banned for 5 minutes. We wait until then plus a margin, and after
    /// 3 429s in a row we stop with AodpStopException. Same rules as the website's jobs (ui/api/_lib/aodpClient.js).
    /// One gate per process: every request of the job passes it.
    /// </summary>
    public sealed class AodpGate
    {
        public const int PerMinute = 80;
        public const int PerFiveMinutes = 250;
        public static readonly TimeSpan MinGap = TimeSpan.FromMilliseconds(750);
        public const int Strikes = 3;
        private static readonly TimeSpan Margin = TimeSpan.FromSeconds(2);
        private static readonly TimeSpan DefaultWait = TimeSpan.FromSeconds(60);
        private static readonly TimeSpan MaxWait = TimeSpan.FromMinutes(6);

        public static AodpGate Shared { get; } = new();

        private readonly SemaphoreSlim _slotGate = new(1, 1); // one request at a time takes its slot
        private readonly object _state = new(); // the fields below
        private readonly Queue<DateTime> _sent = new();
        private DateTime _pausedUntil = DateTime.MinValue;
        private int _streak;
        private string? _stopped;

        public int Requests { get; private set; }
        public int Throttled { get; private set; }
        public TimeSpan Waited { get; private set; }

        /// <summary>Sends a GET through the gate; 429s are waited out here. Any other answer goes back to the caller.</summary>
        public async Task<HttpResponseMessage> GetAsync(HttpClient http, string url)
        {
            while (true)
            {
                ThrowIfStopped();
                await TakeSlotAsync();
                // a stop while this request waited for its slot: it does not go out
                ThrowIfStopped();
                lock (_state) Requests++;
                var resp = await http.GetAsync(url);
                if (resp.StatusCode != HttpStatusCode.TooManyRequests)
                {
                    if (resp.IsSuccessStatusCode)
                        lock (_state) _streak = 0;
                    return resp;
                }

                var wait = WaitAfter429(resp, DateTime.UtcNow);
                resp.Dispose();
                lock (_state)
                {
                    Throttled++;
                    _streak++;
                    var shortUrl = url.Length > 120 ? url[..120] : url;
                    // the pause holds every waiting request, also when the job stops right here
                    var until = DateTime.UtcNow + wait;
                    if (until > _pausedUntil) _pausedUntil = until;
                    if (_streak >= Strikes)
                        _stopped = $"AODP throttled {_streak} times in a row: stopped, nothing more is asked ({shortUrl})";
                    else if (wait > MaxWait)
                        _stopped = $"AODP asks us to wait {(int)wait.TotalSeconds} s: stopped ({shortUrl})";
                    else
                        Console.WriteLine($"AODP throttled (429): waiting {(int)wait.TotalSeconds} s as it asks");
                }
            }
        }

        private void ThrowIfStopped()
        {
            string? stopped;
            lock (_state) stopped = _stopped;
            if (stopped != null) throw new AodpStopException(stopped);
        }

        /// <summary>RateLimit-Reset as Unix seconds (or seconds from now when small), then Retry-After, then 60 s; plus the margin.</summary>
        public static TimeSpan WaitAfter429(HttpResponseMessage resp, DateTime nowUtc)
        {
            if (resp.Headers.TryGetValues("RateLimit-Reset", out var values) &&
                double.TryParse(values.FirstOrDefault(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var reset) && reset > 0)
            {
                var wait = reset > 1e9
                    ? DateTimeOffset.FromUnixTimeMilliseconds((long)(reset * 1000)).UtcDateTime - nowUtc
                    : TimeSpan.FromSeconds(reset);
                return (wait < TimeSpan.Zero ? TimeSpan.Zero : wait) + Margin;
            }
            if (resp.Headers.RetryAfter?.Delta is TimeSpan delta) return delta + Margin;
            if (resp.Headers.RetryAfter?.Date is DateTimeOffset date)
            {
                var wait = date.UtcDateTime - nowUtc;
                return (wait < TimeSpan.Zero ? TimeSpan.Zero : wait) + Margin;
            }
            return DefaultWait + Margin;
        }

        private async Task TakeSlotAsync()
        {
            await _slotGate.WaitAsync();
            try
            {
                while (true)
                {
                    DateTime pausedUntil;
                    lock (_state) pausedUntil = _pausedUntil;
                    var now = DateTime.UtcNow;
                    while (_sent.Count > 0 && _sent.Peek() <= now.AddMinutes(-5)) _sent.Dequeue();
                    var sent = _sent.ToArray();
                    var lastMinute = sent.Where(t => t > now.AddMinutes(-1)).ToArray();
                    var waits = new List<TimeSpan> { pausedUntil - now };
                    if (sent.Length > 0) waits.Add(sent[^1] + MinGap - now);
                    if (lastMinute.Length >= PerMinute) waits.Add(lastMinute[lastMinute.Length - PerMinute].AddMinutes(1) - now);
                    if (sent.Length >= PerFiveMinutes) waits.Add(sent[sent.Length - PerFiveMinutes].AddMinutes(5) - now);
                    var ms = waits.Max();
                    if (ms <= TimeSpan.Zero)
                    {
                        _sent.Enqueue(now);
                        return;
                    }
                    ms += TimeSpan.FromMilliseconds(1);
                    lock (_state) Waited += ms;
                    await Task.Delay(ms);
                }
            }
            finally
            {
                _slotGate.Release();
            }
        }

        /// <summary>The job's last line about AODP; on GitHub a throttled run also leaves a warning the health check shows.</summary>
        public void Report()
        {
            var line = $"AODP: {Requests} requests, {Throttled} throttled (429), waited {(int)Waited.TotalSeconds} s";
            Console.WriteLine(line);
            if (Throttled > 0 && !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")))
                Console.WriteLine($"::warning title=AODP throttled::{line}");
        }
    }
}
