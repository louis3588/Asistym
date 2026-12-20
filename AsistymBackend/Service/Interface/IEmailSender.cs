namespace AsistymBackend.Service.Interface;

public sealed record EmailSendResult(bool Accepted, string? MessageId, string? Error)
{
    public static EmailSendResult Success(string? messageId) => new(true, messageId, null);
    public static EmailSendResult Failure(string error) => new(false, null, error);
}

public interface IEmailSender
{
    Task<EmailSendResult> SendInvitationAsync(
        string recipient,
        string firstName,
        string invitationUrl,
        DateTime expiresAt,
        CancellationToken cancellationToken);

    Task<EmailSendResult> SendPasswordResetAsync(
        string recipient,
        string firstName,
        string resetUrl,
        DateTime expiresAt,
        CancellationToken cancellationToken);
}
