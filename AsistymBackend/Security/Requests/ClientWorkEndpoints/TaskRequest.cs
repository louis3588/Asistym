namespace AsistymBackend.Security.Requests.ClientWorkEndpoints;

public static partial class ClientWorkEndpoints
{
    public record TaskRequest(string? Title, string? Description, string? Pillar, DateTime? DueAt, int? FileId = null);
}
