using System.Net;
using System.Security.Cryptography;
using System.Text;

/// <summary>dotnet check.dll update : به‌روزرسانی با گیت‌هاب ساختگی</summary>
static class UpdaterCheck
{
    sealed class Cut(byte[] part) : MemoryStream(part) // پس از چند بایت قطع می‌شود
    {
        public override ValueTask<int> ReadAsync(Memory<byte> b, CancellationToken c = default) => Position < Length ? base.ReadAsync(b, c) : throw new IOException("cut");
    }

    sealed class Fake(string json, byte[] file, bool cut) : HttpMessageHandler
    {
        bool cut = cut;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage q, CancellationToken _)
        {
            if (q.RequestUri!.Host == "api.github.com") return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json) });
            var from = (int)(q.Headers.Range?.Ranges.First().From ?? 0);
            var r = new HttpResponseMessage(from > 0 ? HttpStatusCode.PartialContent : HttpStatusCode.OK) { Content = cut ? new StreamContent(new Cut(file[..2])) : new ByteArrayContent(file[from..]) };
            cut = false;
            return Task.FromResult(r);
        }
    }

    public static async Task Run()
    {
        var dir = Directory.CreateTempSubdirectory().FullName;
        string exe = Path.Combine(dir, "A.exe"), db = Path.Combine(dir, "A.db");
        byte[] fresh = Encoding.UTF8.GetBytes("new");
        string good = "sha256:" + Convert.ToHexString(SHA256.HashData(fresh)).ToLower(), here = "https://github.com/o/r/releases/download/v2.1.0/A.exe";
        Updater Make(string tag, string sha, string url, bool cut = false) => new("o/r", "A.exe", exe, new Version(2, 0, 9),
            new Fake($$"""{"tag_name":"{{tag}}","assets":[{"name":"x"},{"name":"A.exe","digest":"{{sha}}","size":3,"browser_download_url":"{{url}}"}]}""", fresh, cut));
        void Is(bool ok, string what) { if (!ok) throw new Exception(what); }
        async Task Fails(Func<Task> f, string what) { try { await f(); } catch (Exception e) when (e is InvalidDataException or InvalidOperationException) { Is(File.ReadAllText(exe) == "old" && Directory.GetFiles(dir).Length == 2, what + ": files"); return; } throw new Exception(what); }
        File.WriteAllText(exe, "old"); File.WriteAllText(db, "lists");

        Is(await Make("v2.0.9", good, here).Find() is null, "same version");
        Is(await Make("v2.0.0", good, here).Find() is null, "older version");
        await Fails(() => Make("v2.1.0", good, "https://github.com/other/r/releases/download/v2.1.0/A.exe").Find(), "other repo");
        await Fails(() => Make("v2.1.0", "", here).Find(), "no digest");
        await Fails(() => Make("v2.1.0", good, here).Install(), "install before find");
        var bad = Make("v2.1.0", "sha256:00", here); await bad.Find(); await Fails(bad.Install, "wrong hash");
        var u = Make("v2.10.0", good, here, cut: true);
        Is(await u.Find() == "2.10.0", "newer version");
        await u.Install();
        Is(File.ReadAllText(exe) == "new" && File.ReadAllText(exe + ".old") == "old" && File.ReadAllText(db) == "lists", "swap");
        Updater.CleanUp(exe);
        Is(Directory.GetFiles(dir).Length == 2, "clean up");
        Directory.Delete(dir, true);
        Console.WriteLine("ok");
    }
}
