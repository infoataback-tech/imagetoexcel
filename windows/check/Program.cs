using System.Text.Json.Nodes;

using var store = new Store(args[0]);
while (Console.ReadLine() is { } line)
{
    var q = JsonNode.Parse(line)!;
    var a = new JsonObject { ["call"] = q["call"]?.DeepClone() };
    try { a["result"] = store.Handle(q); } catch (Exception e) { a["error"] = e.Message; }
    Console.WriteLine(a.ToJsonString());
}
