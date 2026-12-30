using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program
{
    public const string Title = "لیست خرید به اکسل";

    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        using var one = new Mutex(true, @"Local\ListToExcel", out var first);
        if (!first && args is ["--updated"]) try { first = one.WaitOne(TimeSpan.FromSeconds(30)); } catch (AbandonedMutexException) { first = true; } // نسخه قبلی در حال بسته شدن است
        if (!first) { Say("برنامه همین حالا باز است.", MessageBoxIcon.Information); return; }
        Updater.CleanUp(Environment.ProcessPath!);
        var file = Path.ChangeExtension(Environment.ProcessPath!, ".db");
        Store store;
        try { store = new Store(file); }
        catch (Exception e)
        {
            Say($"فایل دیتابیس باز نشد:\n{file}\n\nبرنامه را در پوشه‌ای بگذارید که اجازه نوشتن دارد، مثل Desktop یا Documents.\n\n{e.Message}", MessageBoxIcon.Error);
            return;
        }
        using (store) Application.Run(new Window(store));
    }

    public static void Say(string text, MessageBoxIcon icon) =>
        MessageBox.Show(text, Title, MessageBoxButtons.OK, icon, MessageBoxDefaultButton.Button1, MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign);
}

sealed class Window : Form
{
    const string Home = "https://app.example/";
    readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(0x06, 0x22, 0x2d) };
    readonly Store store;
    string? lastExcel;
    static readonly Version version = typeof(Window).Assembly.GetName().Version!;
    readonly Updater update = new("infoataback-tech/imagetoexcel", "ListToExcel.exe", Environment.ProcessPath!, new Version(version.Major, version.Minor, version.Build));

    public Window(Store store)
    {
        this.store = store;
        Text = Program.Title;
        Icon = new Icon(Resource("icon.ico")!);
        BackColor = Color.FromArgb(0x06, 0x22, 0x2d);
        ClientSize = LogicalToDeviceUnits(new Size(1320, 820));
        MinimumSize = LogicalToDeviceUnits(new Size(760, 560));
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        Controls.Add(web);
        Load += async (_, _) => await Start();
    }

    // نوار عنوان هم‌رنگ برنامه (ویندوز ۱۱؛ ویندوز ۱۰ آن را نادیده می‌گیرد)
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int back = 0x2d2206, text = 0xffffff;
        DwmSetWindowAttribute(Handle, 35, ref back, 4);
        DwmSetWindowAttribute(Handle, 36, ref text, 4);
    }

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(nint hwnd, int attr, ref int value, int size);

    async Task Start()
    {
        try
        {
            // پوشه کاری WebView2 کنار exe ساخته نشود
            var cache = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ListToExcel");
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, cache));
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Program.Say("روی این ویندوز «Microsoft Edge WebView2 Runtime» نصب نیست. این بخش رایگان مایکروسافت را یک بار نصب کنید و برنامه را دوباره باز کنید.\n\nبا زدن OK صفحه دانلود باز می‌شود.", MessageBoxIcon.Warning);
            Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/") { UseShellExecute = true });
            Close(); return;
        }
        catch (Exception e) { Program.Say("پنجره برنامه آماده نشد:\n" + e.Message, MessageBoxIcon.Error); Close(); return; }

        var core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = core.Settings.IsStatusBarEnabled = core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = core.Settings.IsPasswordAutosaveEnabled = false;
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) =>
        {
            // فقط فایل‌های داخل exe؛ صفحه هیچ درخواستی به اینترنت نمی‌فرستد (به‌روزرسانی جدا و فقط با دکمه است: Updater.cs)
            var url = new Uri(e.Request.Uri);
            if (url.Scheme is "blob" or "data") return;
            var name = url.AbsolutePath.TrimStart('/') is { Length: > 0 } p ? p : "index.html";
            var body = url.Host == new Uri(Home).Host ? Resource(name) : null;
            var type = Path.GetExtension(name) switch { ".html" => "text/html; charset=utf-8", ".js" => "text/javascript; charset=utf-8", ".woff2" => "font/woff2", _ => "application/octet-stream" };
            e.Response = core.Environment.CreateWebResourceResponse(body, body is null ? 404 : 200, body is null ? "Not Found" : "OK", "Content-Type: " + type);
        };
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Home);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.WebMessageReceived += (_, e) =>
        {
            if (!e.Source.StartsWith(Home)) return;
            var q = JsonNode.Parse(e.WebMessageAsJson)!;
            BeginInvoke(() => Answer(q)); // پنجره ذخیره نباید داخل رویداد WebView2 باز شود
        };
        core.Navigate(Home);
    }

    async void Answer(JsonNode q)
    {
        var a = new JsonObject { ["call"] = q["call"]!.DeepClone() };
        try
        {
            a["result"] = (string?)q["op"] switch
            {
                "excel" => SaveExcel(q),
                "open" => Open(),
                "version" => version.ToString(3),
                "update" => await update.Find(),
                "install" => await Install(),
                _ => store.Handle(q),
            };
        }
        catch (Exception e) { a["error"] = (string?)q["op"] is "update" or "install" ? Updater.Explain(e) : e.Message; }
        web.CoreWebView2.PostWebMessageAsJson(a.ToJsonString());
    }

    JsonNode? SaveExcel(JsonNode q)
    {
        using var d = new SaveFileDialog { Title = "ذخیره اکسل", FileName = (string)q["name"]!, Filter = "Excel (*.xlsx)|*.xlsx", DefaultExt = "xlsx" };
        if (d.ShowDialog(this) != DialogResult.OK) return null;
        File.WriteAllBytes(d.FileName, Convert.FromBase64String((string)q["b64"]!));
        lastExcel = d.FileName;
        return Path.GetFileName(d.FileName);
    }

    JsonNode? Open()
    {
        if (lastExcel is not null) Process.Start(new ProcessStartInfo(lastExcel) { UseShellExecute = true });
        return null;
    }

    async Task<JsonNode?> Install()
    {
        await update.Install();
        update.Restart();
        BeginInvoke(Close);
        return null;
    }

    static Stream? Resource(string name) => typeof(Window).Assembly.GetManifestResourceStream(name);
}
