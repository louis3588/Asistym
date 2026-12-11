namespace AsistymBackend.Security.Requests.BlogEndpoints;

public static partial class BlogEndpoints
{
    public record LabelInput(string? Name, string? Colour);
}
