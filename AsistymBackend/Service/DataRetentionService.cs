using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace AsistymBackend.Service;

public sealed record DataRetentionResult(int PasswordResetTokensDeleted, int NotificationsDeleted, int InvitationsDeleted);

public sealed class DataRetentionService(AsistymDbContext db, TimeProvider? timeProvider = null, ILogger<DataRetentionService>? logger = null)
{
    private const long RetentionLock = 8_314_772_109;
    private const int InvitationBatchSize = 500;

    public async Task<DataRetentionResult?> RunScheduledCleanupAsync(CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = $"SELECT pg_try_advisory_xact_lock({RetentionLock})";

        if ((bool)(await command.ExecuteScalarAsync(cancellationToken) ?? false) == false)
            return null;

        var now = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var resetTokensDeleted = await db.PasswordResetTokens
            .Where(token => token.UsedAt != null || token.ExpiresAt <= now)
            .ExecuteDeleteAsync(cancellationToken);

        var notificationsDeleted = 0;
        if (now.DayOfWeek == DayOfWeek.Monday)
        {
            notificationsDeleted = await db.ClientNotifications
                .Where(notification => notification.ClearedAt != null)
                .ExecuteDeleteAsync(cancellationToken);
        }

        var invitationsDeleted = 0;
        if (now.DayOfWeek == DayOfWeek.Thursday)
        {
            var invitationIds = await db.ClientInvitations.AsNoTracking()
                .Where(invitation => invitation.AcceptedAt == null && invitation.ExpiresAt <= now &&
                    invitation.Client.AccountState == AccountState.Unactivated &&
                    invitation.Client.PasswordHash == null)
                .OrderBy(invitation => invitation.Id)
                .Take(InvitationBatchSize)
                .Select(invitation => invitation.Id)
                .ToListAsync(cancellationToken);

            if (invitationIds.Count > 0)
            {
                invitationsDeleted = await db.ClientInvitations
                    .Where(invitation => invitationIds.Contains(invitation.Id))
                    .ExecuteDeleteAsync(cancellationToken);
            }
        }

        await transaction.CommitAsync(cancellationToken);
        var result = new DataRetentionResult(resetTokensDeleted, notificationsDeleted, invitationsDeleted);
        logger?.LogInformation("Scheduled data retention removed {PasswordResetTokens} reset tokens, {Notifications} cleared notifications and {Invitations} expired invitations.",
            result.PasswordResetTokensDeleted, result.NotificationsDeleted, result.InvitationsDeleted);
        return result;
    }
}
