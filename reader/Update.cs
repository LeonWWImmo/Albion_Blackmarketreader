// Newer versions of this program. It asks blackmarketreader.com for one small file that says which version is the newest;
// the question carries nothing about the player. A new version is only put in place after a click, and only when it is signed
// with the key that belongs to this program: whoever got into the website alone could not hand out another one.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace IslandReader
{
    sealed class NewVersion
    {
        const string Key = "rh7eaQlgUJ1rZoEaw//OR4K9+dcrBzNG1QQrTV8cHW0rh2y/3mbCjTonqyMG0mTuUIZk+3zbeKcCa8HbZXRbOAEalimZmz+5Yby9cQRhBVhZdKZtpUnCUSy8Y8jFhwaPg7OMaS6AzBsfPyiLrhUlIopSdDK+hdeR8TV9jrJjY2s0pGGEIF+n+0qeb2A80S519sYQH+O+6JwgI98HBLRleVlIG0O5Zd7P+KzbtMCKOqib8DciY7JbsjMq0avePSbjuTZez9HhRN3/C77t/TPw/ON6fMoBGTCf0pZIEpE8owQdPF75rEK7UtQUeKarfMOpqYZPGhGVpAd8oT9uCk+QSwMAegpPcokvD5Qc7A72R5jpkNQkAVaatQYnm/glAhZdgq58Loz+L9Ou+Yo4naoARWUcilWO/hsNwPVDcvXueVXBWAl9ZuRuopuHSzV5baH2G1tLOCFvJgm1zQUONFKfoKUSBTLvYKxNh8ezXG0F2glc1eatyw0vgopA888KG8Y5";
        const string Exe = "blackmarketreader.exe";
#if TEST
        internal static string Site;
#else
        const string Site = "https://blackmarketreader.com/download/";
#endif

        public readonly int Version;
        readonly string hash;

        NewVersion(int version, string sha256)
        {
            Version = version;
            hash = sha256;
        }

        /// <summary>The newer version, null when this one is the newest. Throws when the website cannot be reached.</summary>
        public static NewVersion Look(int own)
        {
            Match m = Regex.Match(Encoding.UTF8.GetString(Get("version.json")), "^\\s*\\{\\s*\"version\": ?([0-9]{1,6}),\\s*\"sha256\": ?\"([0-9a-f]{64})\",\\s*\"signature\": ?\"([A-Za-z0-9+/=]{1,1000})\"\\s*\\}\\s*$");
            if (!m.Success) return null;
            int version = int.Parse(m.Groups[1].Value);
            if (version <= own || !Signed(Exe + " " + version + " " + m.Groups[2].Value, m.Groups[3].Value)) return null;
            return new NewVersion(version, m.Groups[2].Value);
        }

#if TEST
        internal static NewVersion Made(int version) { return new NewVersion(version, ""); }
#endif

        static bool Signed(string text, string signature)
        {
            using (var rsa = new RSACryptoServiceProvider())
            {
                rsa.PersistKeyInCsp = false;
                rsa.FromXmlString("<RSAKeyValue><Modulus>" + Key + "</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>");
                try { return rsa.VerifyData(Encoding.UTF8.GetBytes(text), "SHA256", Convert.FromBase64String(signature)); }
                catch (FormatException) { return false; }
                catch (CryptographicException) { return false; }
            }
        }

        static byte[] Get(string file)
        {
            ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; // TLS 1.2, which this old .NET leaves out
            using (var web = new WebClient()) return web.DownloadData(Site + file);
        }

        static string Hash(byte[] b)
        {
            using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(b)).Replace("-", "").ToLowerInvariant();
        }

        /// <summary>Puts the new version in the place of `exe`; what went wrong in words, null when it is there.</summary>
        public string Install(string exe)
        {
            string fresh = exe + ".new", old = exe + ".old";
            try
            {
                byte[] b = Get(Exe + "?v=" + Version);
                if (Hash(b) != hash) return "The download is not complete. Try again later.";
                File.WriteAllBytes(fresh, b);
                File.Delete(old);
                File.Move(exe, old); // a running program can be renamed, but not written over
                try { File.Move(fresh, exe); }
                catch
                {
                    File.Move(old, exe);
                    throw;
                }
                return null;
            }
            catch (WebException) { return "The website does not answer. Try again later."; }
            catch (IOException) { return "Windows did not let it be replaced. Try again later."; }
            catch (UnauthorizedAccessException) { return "Windows did not let it be replaced. Try again later."; }
        }

        /// <summary>Starts what Install put there. The file is held and looked at once more, so nobody can swap it in between.</summary>
        public bool Start(string exe, string arguments)
        {
            using (var held = new FileStream(exe, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                var b = new byte[held.Length];
                for (int at = 0, n; at < b.Length && (n = held.Read(b, at, b.Length - at)) > 0; at += n) { }
                if (Hash(b) != hash) return false;
                using (Process.Start(new ProcessStartInfo(exe, arguments) { UseShellExecute = false })) return true;
            }
        }

        /// <summary>The version before, left behind by the last update.</summary>
        public static void Tidy(string exe)
        {
            try { File.Delete(exe + ".old"); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
