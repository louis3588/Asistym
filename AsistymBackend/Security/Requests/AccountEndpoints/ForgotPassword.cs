namespace AsistymBackend.Security.Requests.AccountEndpoints;

public static partial class AccountEndpoints
{
    public record ForgotPassword(string? Email);
}
