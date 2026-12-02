namespace AsistymBackend.Security;

public static partial class AccountEndpoints
{
    public record PasswordChange(string? CurrentPassword, string? NewPassword);
}
