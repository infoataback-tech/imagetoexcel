using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

/// <summary>همه داده‌ها در یک فایل SQLite. درخواست‌ها JSON هستند و از صفحه برنامه می‌آیند.</summary>
public sealed class Store : IDisposable
{
    readonly SqliteConnection db;

    public Store(string file)
    {
        db = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = file, Pooling = false }.ToString());
        db.Open();
        Run("""
            PRAGMA foreign_keys = ON;
            CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, saved TEXT NOT NULL, data TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS pages(list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE, n INTEGER NOT NULL,
                name TEXT NOT NULL, image BLOB NOT NULL, PRIMARY KEY(list_id, n));
            CREATE TABLE IF NOT EXISTS staff(code TEXT PRIMARY KEY, name TEXT NOT NULL);
            """);
    }

    public JsonNode? Handle(JsonNode q)
    {
        long id = q["id"]?.GetValue<long>() ?? 0, n = q["n"]?.GetValue<long>() ?? 0;
        switch ((string?)q["op"])
        {
            case "all":
                return Rows("SELECT id, saved, data FROM lists ORDER BY saved DESC", r =>
                {
                    var o = JsonNode.Parse(r.GetString(2))!.AsObject();
                    o["id"] = r.GetInt64(0); o["saved"] = r.GetString(1);
                    return o;
                });
            case "put":
                Run("INSERT INTO lists VALUES($id,$saved,$data) ON CONFLICT(id) DO UPDATE SET saved=$saved, data=$data",
                    ("$id", id), ("$saved", (string)q["saved"]!), ("$data", q["data"]!.ToJsonString()));
                return null;
            case "del": Run("DELETE FROM lists WHERE id=$id", ("$id", id)); return null;
            case "pages":
                return Rows("SELECT n, name FROM pages WHERE list_id=$id ORDER BY n",
                    r => new JsonObject { ["n"] = r.GetInt64(0), ["name"] = r.GetString(1) }, ("$id", id));
            case "page":
                return Rows("SELECT image FROM pages WHERE list_id=$id AND n=$n",
                    r => JsonValue.Create(Convert.ToBase64String((byte[])r[0])), ("$id", id), ("$n", n)).FirstOrDefault()?.DeepClone();
            case "putPage":
                Run("INSERT OR REPLACE INTO pages VALUES($id,$n,$name,$image)",
                    ("$id", id), ("$n", n), ("$name", (string)q["name"]!), ("$image", Convert.FromBase64String((string)q["b64"]!)));
                return null;
            case "delPage": Run("DELETE FROM pages WHERE list_id=$id AND n=$n", ("$id", id), ("$n", n)); return null;
            case "staff": return Rows("SELECT code, name FROM staff", r => new JsonArray(r.GetString(0), r.GetString(1)));
            case "putStaff": // فهرست تازه جای قبلی را می‌گیرد؛ یا کامل، یا هیچ
                Run("BEGIN");
                try
                {
                    Run("DELETE FROM staff");
                    foreach (var p in q["staff"]!.AsArray()) Run("INSERT OR REPLACE INTO staff VALUES($c,$n)", ("$c", (string)p![0]!), ("$n", (string)p[1]!));
                    Run("COMMIT");
                }
                catch { Run("ROLLBACK"); throw; }
                return null;
            default: throw new InvalidOperationException("op");
        }
    }

    JsonArray Rows(string sql, Func<SqliteDataReader, JsonNode?> map, params (string, object)[] args)
    {
        using var c = Cmd(sql, args);
        using var r = c.ExecuteReader();
        var a = new JsonArray();
        while (r.Read()) a.Add(map(r));
        return a;
    }

    void Run(string sql, params (string, object)[] args) { using var c = Cmd(sql, args); c.ExecuteNonQuery(); }

    SqliteCommand Cmd(string sql, (string, object)[] args)
    {
        var c = db.CreateCommand();
        c.CommandText = sql;
        foreach (var (k, v) in args) c.Parameters.AddWithValue(k, v);
        return c;
    }

    public void Dispose() => db.Dispose();
}
