namespace AsistymBackend.Security.Requests.AccountEndpoints;

public static partial class AccountEndpoints
{
    public record Credentials(string? Email, string? Password);
}
