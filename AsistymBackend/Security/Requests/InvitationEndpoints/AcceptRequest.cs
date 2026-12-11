namespace AsistymBackend.Security.Requests.InvitationEndpoints;

public static partial class InvitationEndpoints
{
    public record AcceptRequest(string? Token, string? Password);
}
