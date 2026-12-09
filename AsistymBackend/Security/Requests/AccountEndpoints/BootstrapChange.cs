namespace AsistymBackend.Security.Requests.AccountEndpoints;

public static partial class AccountEndpoints
{
    public record BootstrapChange(string? Email, string? Password, string? NewPassword);
}
