namespace AsistymBackend.Security.Requests.AccountEndpoints;

public static partial class AccountEndpoints
{
    public record PasswordChange(string? CurrentPassword, string? NewPassword);
}
