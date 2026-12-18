using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Net.Http;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using AlbionProfitChecker.Models;

namespace AlbionProfitChecker.Services
{
    public class AlbionApiService
    {
        private readonly HttpClient _http;
        private readonly string _apiBase;
        private readonly AodpGate _gate;
        public const string UserAgent = "BlackmarketReader/1.0 (+https://blackmarketreader.com)";
        /// <summary>
        /// Each item's history per location, asked once per run: the sync needs the Black Market history
        /// of an item for every city it checks, and it is the same answer each time. Failed calls and empty
        /// answers are not kept: those are asked again, as before (the --history-retries retry).
        /// </summary>
        private readonly ConcurrentDictionary<string, Lazy<Task<List<HistoryPoint>?>>> _history = new(StringComparer.OrdinalIgnoreCase);
        private const int MAX_PRICE_AGE_DAYS = 90; 
        private static readonly JsonSerializerOptions _jsonOptions = new()
        {
            PropertyNameCaseInsensitive = true,
            NumberHandling = JsonNumberHandling.AllowReadingFromString
        };

        public AlbionApiService(HttpClient? http = null, string? apiBase = null, AodpGate? gate = null)
        {
            _gate = gate ?? AodpGate.Shared;
            if (http != null)
            {
                _http = http;
            }
            else
            {
                var handler = new HttpClientHandler
                {
                    AutomaticDecompression = DecompressionMethods.All
                };
                _http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(20) };
                _http.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
            }

            _apiBase = (apiBase ?? "https://west.albion-online-data.com/api/v2/stats").TrimEnd('/');
        }

        /// <summary>
        /// Liefert (sell_price_min, Datum) für Location. 
        /// Nimmt zuerst Preise <= MAX_PRICE_AGE_DAYS, sonst den jüngsten beliebigen Preis.
        /// </summary>
        public async Task<(int price, DateTime? dateUtc)> GetSellPriceMinAsync(string itemId, string location)
        {
            var url = $"{_apiBase}/prices/{Uri.EscapeDataString(itemId)}.json?locations={Uri.EscapeDataString(location)}";
            using var resp = await _gate.GetAsync(_http, url);
            if (!resp.IsSuccessStatusCode)
            {
                Console.WriteLine($"WARN: Price {url} -> {(int)resp.StatusCode}");
                return (0, null);
            }

            var json = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);

            int freshestPrice = 0;
            DateTime? freshestDate = null;

            foreach (var el in doc.RootElement.EnumerateArray())
            {
                if (!el.TryGetProperty("city", out var cityEl)) continue;
                if (!string.Equals(cityEl.GetString(), location, StringComparison.OrdinalIgnoreCase)) continue;

                // Preis lesen
                int price = 0;
                if (el.TryGetProperty("sell_price_min", out var p))
                {
                    if (p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var n)) price = n;
                    else if (p.ValueKind == JsonValueKind.String && int.TryParse(p.GetString(), out n)) price = n;
                }
                if (price <= 0) continue;

                // Datum lesen
                DateTime? priceDate = null;
                if (el.TryGetProperty("sell_price_min_date", out var dEl))
                {
                    var ds = dEl.GetString();
                    if (DateTime.TryParse(ds, out var dt)) priceDate = dt.ToUniversalTime();
                }

                // 1) Frischer Preis? -> sofort nehmen
                if (priceDate.HasValue && priceDate.Value >= DateTime.UtcNow.AddDays(-MAX_PRICE_AGE_DAYS))
                    return (price, priceDate);

                // 2) Sonst den "jüngsten" merken als Fallback
                if (priceDate == null || freshestDate == null || priceDate > freshestDate)
                {
                    freshestDate = priceDate;
                    freshestPrice = price;
                }
            }

            return (freshestPrice, freshestDate);
        }

        /// <summary>
        /// Holt Tages-Historie (avg_price, item_count) der letzten 'days' Tage (alle Qualities).
        /// AODP wird pro Item und Location nur einmal pro Lauf gefragt (_history).
        /// </summary>
        public async Task<List<HistoryPoint>> GetHistoryAsync(string itemId, string location, int days = 14)
        {
            var key = $"{itemId}|{location}";
            var entry = _history.GetOrAdd(key, _ => new Lazy<Task<List<HistoryPoint>?>>(() => FetchHistoryAsync(itemId, location)));
            List<HistoryPoint>? all;
            try
            {
                all = await entry.Value;
            }
            catch
            {
                _history.TryRemove(new KeyValuePair<string, Lazy<Task<List<HistoryPoint>?>>>(key, entry));
                throw;
            }
            if (all == null || all.Count == 0)
            {
                // failed or empty: not kept, a later call asks again
                _history.TryRemove(new KeyValuePair<string, Lazy<Task<List<HistoryPoint>?>>>(key, entry));
                return new();
            }
            var cutoff = DateTime.UtcNow.AddDays(-days);
            return all.Where(p => p.Timestamp.ToUniversalTime() >= cutoff).ToList();
        }

        /// <summary>Every history point AODP has for the item at the location, or null when the call failed.</summary>
        private async Task<List<HistoryPoint>?> FetchHistoryAsync(string itemId, string location)
        {
            var url = $"{_apiBase}/history/{Uri.EscapeDataString(itemId)}.json?locations={Uri.EscapeDataString(location)}&time-scale=24";
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                try
                {
                    using var resp = await _gate.GetAsync(_http, url);
                    if (resp.IsSuccessStatusCode)
                    {
                        var json = await resp.Content.ReadAsStringAsync();
                        using var doc = JsonDocument.Parse(json);

                        var points = new List<HistoryPoint>();

                        foreach (var series in doc.RootElement.EnumerateArray())
                        {
                            if (!series.TryGetProperty("location", out var locEl)) continue;
                            if (!string.Equals(locEl.GetString(), location, StringComparison.OrdinalIgnoreCase)) continue;
                            if (!series.TryGetProperty("data", out var dataEl) || dataEl.ValueKind != JsonValueKind.Array) continue;

                            // quality beachten -> wir nehmen ALLE zusammen
                            foreach (var row in dataEl.EnumerateArray())
                            {
                                var tsStr = row.TryGetProperty("timestamp", out var tsEl) ? tsEl.GetString() : null;
                                var count = row.TryGetProperty("item_count", out var cEl) && cEl.TryGetInt32(out var cVal) ? cVal : 0;
                                var avgP = row.TryGetProperty("avg_price", out var apEl) && apEl.TryGetInt32(out var apVal) ? apVal : 0;

                                if (!DateTime.TryParse(tsStr, out var ts)) continue;

                                points.Add(new HistoryPoint
                                {
                                    Timestamp = ts,
                                    ItemCount = count,
                                    AvgPrice = avgP
                                });
                            }
                        }

                        return points;
                    }

                    // a 429 never gets here: the gate waits it out (or stops the job)
                    Console.WriteLine($"WARN: History {url} -> {(int)resp.StatusCode}");
                    return null;
                }
                catch (Exception ex) when (ex is OperationCanceledException or HttpRequestException or IOException or JsonException)
                {
                    // Timeout / network blip / malformed body: retry a couple of times, then
                    // skip this item with empty history instead of crashing the whole pipeline.
                    if (attempt < 3)
                    {
                        await Task.Delay(800);
                        continue;
                    }
                    Console.WriteLine($"WARN: History {url} -> {ex.GetType().Name}: {ex.Message}");
                    return null;
                }
            }

            return null;
        }

        /// <summary>
        /// Aggregiert die History: Durchschnittspreis + Verkäufe pro Tag über alle Qualities.
        /// </summary>
        public (double AvgPrice, double SoldPerDay) AggregateHistory(List<HistoryPoint> points, int days)
        {
            if (points.Count == 0) return (0, 0);

            var avgPrice = points.Average(p => p.AvgPrice);
            var totalCount = points.Sum(p => p.ItemCount);
            var soldPerDay = totalCount / (double)days;

            return (avgPrice, soldPerDay);

        }
        
        /// <summary>
        /// Holt Min-Sell-Preise für viele Items auf einmal.
        /// Nutzt v2/prices und berücksichtigt Datum (frische Preise zuerst).
        /// </summary>
        public async Task<Dictionary<string, (int Price, DateTime? DateUtc)>> GetSellPriceMinBulkAsync(
            IEnumerable<string> itemIds, string location, int? maxPriceAgeDays = null)
        {
            var result = new Dictionary<string, (int, DateTime?)>(StringComparer.OrdinalIgnoreCase);
            var fresh = new Dictionary<string, (int Price, DateTime DateUtc)>(StringComparer.OrdinalIgnoreCase);
            var fallback = new Dictionary<string, (int Price, DateTime? DateUtc)>(StringComparer.OrdinalIgnoreCase);

            var ids = itemIds.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (ids.Count == 0) return result;

            var url = $"{_apiBase}/prices/{string.Join(",", ids)}.json?locations={Uri.EscapeDataString(location)}";
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                try
                {
                    using var resp = await _gate.GetAsync(_http, url);
                    if (!resp.IsSuccessStatusCode)
                    {
                        // a 429 never gets here: the gate waits it out (or stops the job)
                        Console.WriteLine($"WARN: Prices {url} -> {(int)resp.StatusCode}");
                        return result;
                    }

                    var json = await resp.Content.ReadAsStringAsync();
                    using var doc = JsonDocument.Parse(json);
                    DateTime? ageLimit = maxPriceAgeDays.HasValue ? DateTime.UtcNow.AddDays(-maxPriceAgeDays.Value) : null;

                    foreach (var el in doc.RootElement.EnumerateArray())
                    {
                        var id = el.TryGetProperty("item_id", out var idEl) ? idEl.GetString() : null;
                        var city = el.TryGetProperty("city", out var cityEl) ? cityEl.GetString() : null;

                        if (string.IsNullOrWhiteSpace(id) || !string.Equals(city, location, StringComparison.OrdinalIgnoreCase))
                            continue;

                        int price = 0;
                        if (el.TryGetProperty("sell_price_min", out var p))
                        {
                            if (p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var n)) price = n;
                            else if (p.ValueKind == JsonValueKind.String && int.TryParse(p.GetString(), out n)) price = n;
                        }

                        DateTime? priceDate = null;
                        if (el.TryGetProperty("sell_price_min_date", out var dEl))
                        {
                            var ds = dEl.GetString();
                            if (DateTime.TryParse(ds, out var dt)) priceDate = dt.ToUniversalTime();
                        }

                        if (price <= 0) continue;

                        bool isFresh = priceDate.HasValue && ageLimit.HasValue && priceDate.Value >= ageLimit.Value;

                        if (isFresh)
                        {
                            if (!fresh.TryGetValue(id, out var existing) || priceDate.Value > existing.DateUtc)
                                fresh[id] = (price, priceDate.Value);
                        }
                        else
                        {
                            if (!fallback.TryGetValue(id, out var existing) || (priceDate ?? DateTime.MinValue) > existing.DateUtc.GetValueOrDefault(DateTime.MinValue))
                                fallback[id] = (price, priceDate);
                        }
                    }

                    foreach (var kvp in fresh)
                        result[kvp.Key] = (kvp.Value.Price, kvp.Value.DateUtc);

                    foreach (var kvp in fallback)
                        if (!result.ContainsKey(kvp.Key))
                            result[kvp.Key] = (kvp.Value.Price, kvp.Value.DateUtc);

                    return result;
                }
                catch (Exception ex) when (ex is OperationCanceledException or HttpRequestException or IOException or JsonException)
                {
                    // Timeout / network blip / malformed body: retry a couple of times, then skip
                    // this batch (its items stay unpriced) instead of crashing the whole pipeline.
                    if (attempt < 3)
                    {
                        await Task.Delay(800);
                        continue;
                    }
                    Console.WriteLine($"WARN: Prices {url} -> {ex.GetType().Name}: {ex.Message}");
                    return result;
                }
            }

            return result;
        }


    }
}
