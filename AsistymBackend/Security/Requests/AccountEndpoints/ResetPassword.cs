namespace AsistymBackend.Security.Requests.AccountEndpoints;

public static partial class AccountEndpoints
{
    public record ResetPassword(string? Token, string? NewPassword);
}
