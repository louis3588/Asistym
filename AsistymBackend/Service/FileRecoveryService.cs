using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace AsistymBackend.Service;

public enum UploadObjectOutcome
{
    LeaseLost,
    Missing,
    SizeMismatch,
    MissingChecksum,
    ChecksumMismatch,
    MatchingChecksum
}

public class FileRecoveryService(AsistymDbContext db, IFileStore store, TimeProvider? timeProvider = null, ILogger<FileRecoveryService>? logger = null)
{
    private const long RecoveryLock = 4_713_940_022;
    private static readonly TimeSpan PendingUploadMaximumAge = TimeSpan.FromDays(1);

    public async Task<int> MarkStalePendingUploadsForDeletionAsync(DateTime utcNow, CancellationToken cancellationToken)
    {
        if (utcNow.Kind != DateTimeKind.Utc) throw new ArgumentException("The recovery time must be UTC.");

        var cutoff = utcNow.Subtract(PendingUploadMaximumAge);
        var staleUploads = await db.StoredFiles
            .Where(file => file.Status == StoredFileStatus.Pending && file.CreatedAt <= cutoff)
            .ToListAsync(cancellationToken);

        foreach (var file in staleUploads)
        {
            file.Status = StoredFileStatus.Deleting;
            file.UploadLeaseId = null;
            file.UploadLeaseExpiresAt = null;
        }

        await db.SaveChangesAsync(cancellationToken);
        return staleUploads.Count;
    }

    public async Task<bool> TryFinaliseConfirmedUploadAsync(int fileId, Guid leaseId, CancellationToken cancellationToken)
    {
        if (leaseId == Guid.Empty) return false;

        var now = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var confirmed = await db.StoredFiles.AsNoTracking().AnyAsync(file => file.Id == fileId &&
            file.Status == StoredFileStatus.Recovering && file.UploadLeaseId == leaseId && file.UploadWriteConfirmed &&
            file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt > now, cancellationToken);

        if (!confirmed || await InspectClaimedUploadAsync(fileId, leaseId, cancellationToken) != UploadObjectOutcome.MatchingChecksum)
            return false;

        now = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var updated = await db.StoredFiles.Where(file => file.Id == fileId &&
                file.Status == StoredFileStatus.Recovering && file.UploadLeaseId == leaseId && file.UploadWriteConfirmed &&
                file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt > now)
            .ExecuteUpdateAsync(update => update
                .SetProperty(file => file.Status, StoredFileStatus.Ready)
                .SetProperty(file => file.UploadLeaseId, (Guid?)null)
                .SetProperty(file => file.UploadLeaseExpiresAt, (DateTime?)null), cancellationToken);

        return updated == 1;
    }

    public async Task<UploadObjectOutcome> InspectClaimedUploadAsync(int fileId, Guid leaseId, CancellationToken cancellationToken)
    {
        var now = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var file = await db.StoredFiles.AsNoTracking().SingleOrDefaultAsync(entry => entry.Id == fileId &&
            entry.Status == StoredFileStatus.Recovering && entry.UploadLeaseId == leaseId &&
            entry.UploadLeaseExpiresAt != null && entry.UploadLeaseExpiresAt > now, cancellationToken);

        if (file is null) return UploadObjectOutcome.LeaseLost;

        var remoteSize = await store.GetSizeAsync(file.ObjectKey, cancellationToken);
        string? remoteChecksum = null;
        if (remoteSize == file.SizeBytes && !string.IsNullOrEmpty(file.ContentSha256))
            remoteChecksum = await store.CalculateSha256Async(file.ObjectKey, file.SizeBytes, cancellationToken);

        now = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var stillOwned = await db.StoredFiles.AsNoTracking().AnyAsync(entry => entry.Id == fileId &&
            entry.Status == StoredFileStatus.Recovering && entry.UploadLeaseId == leaseId &&
            entry.UploadLeaseExpiresAt != null && entry.UploadLeaseExpiresAt > now, cancellationToken);

        if (!stillOwned) return UploadObjectOutcome.LeaseLost;
        if (remoteSize is null) return UploadObjectOutcome.Missing;
        if (remoteSize != file.SizeBytes) return UploadObjectOutcome.SizeMismatch;
        if (string.IsNullOrEmpty(file.ContentSha256)) return UploadObjectOutcome.MissingChecksum;
        return string.Equals(file.ContentSha256, remoteChecksum, StringComparison.Ordinal)
            ? UploadObjectOutcome.MatchingChecksum : UploadObjectOutcome.ChecksumMismatch;
    }

    public async Task<bool> TryRenewUploadLeaseAsync(int fileId, Guid leaseId, DateTime utcNow, CancellationToken cancellationToken)
    {
        if (utcNow.Kind != DateTimeKind.Utc) throw new ArgumentException("The renewal time must be UTC.");
        if (leaseId == Guid.Empty) throw new ArgumentException("An upload lease is required.");

        // The conditional update ensures an expired or superseded lease cannot
        // be revived after another process has claimed it.
        var updated = await db.StoredFiles.Where(file => file.Id == fileId &&
                file.Status == StoredFileStatus.Pending && file.UploadLeaseId == leaseId &&
                file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt > utcNow)
            .ExecuteUpdateAsync(update => update
                .SetProperty(file => file.UploadLeaseExpiresAt, utcNow.AddMinutes(30)), cancellationToken);

        return updated == 1;
    }

    public async Task<Guid?> TryClaimExpiredUploadAsync(int fileId, DateTime utcNow, CancellationToken cancellationToken)
    {
        if (utcNow.Kind != DateTimeKind.Utc) throw new ArgumentException("The recovery time must be UTC.");

        var leaseId = Guid.NewGuid();
        var claimed = await db.StoredFiles.Where(file => file.Id == fileId &&
                (file.Status == StoredFileStatus.Pending || file.Status == StoredFileStatus.Recovering) &&
                file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt <= utcNow)
            .ExecuteUpdateAsync(update => update
                .SetProperty(file => file.Status, StoredFileStatus.Recovering)
                .SetProperty(file => file.UploadLeaseId, leaseId)
                .SetProperty(file => file.UploadLeaseExpiresAt, utcNow.AddMinutes(30)), cancellationToken);

        // Claiming alone never releases quota or deletes a remote object.
        return claimed == 1 ? leaseId : null;
    }

    public async Task<int?> RetryPendingDeletionsAsync(CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await using var command = db.Database.GetDbConnection().CreateCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = $"SELECT pg_try_advisory_xact_lock({RecoveryLock})";

        if ((bool)(await command.ExecuteScalarAsync(cancellationToken) ?? false) == false)
        {
            return null;
        }

        var utcNow = (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime;
        var stalePendingUploads = await MarkStalePendingUploadsForDeletionAsync(utcNow, cancellationToken);
        var expiredIds = await db.StoredFiles.AsNoTracking()
            .Where(file => (file.Status == StoredFileStatus.Pending || file.Status == StoredFileStatus.Recovering) &&
                file.UploadLeaseExpiresAt != null && file.UploadLeaseExpiresAt <= utcNow)
            .OrderBy(file => file.Id).Select(file => file.Id).Take(100).ToListAsync(cancellationToken);

        var claimedUploads = 0;
        var finalisedUploads = 0;
        foreach (var fileId in expiredIds)
        {
            var leaseId = await TryClaimExpiredUploadAsync(fileId, utcNow, cancellationToken);
            if (leaseId is not null)
            {
                claimedUploads++;
                if (await TryFinaliseConfirmedUploadAsync(fileId, leaseId.Value, cancellationToken))
                    finalisedUploads++;
            }
        }

        var files = await db.StoredFiles.Where(file => file.Status == StoredFileStatus.Deleting)
            .OrderBy(file => file.Id).Take(100).ToListAsync(cancellationToken);

        foreach (var file in files)
        {
            await store.DeleteAsync(file.ObjectKey, cancellationToken);
            db.StoredFiles.Remove(file);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        logger?.LogInformation("File recovery marked {StalePending} stale pending uploads for deletion, claimed {Claimed} expired uploads and finalised {Finalised} confirmed uploads.",
            stalePendingUploads, claimedUploads, finalisedUploads);
        return files.Count;
    }

    public async Task<bool> RetryDeletionAsync(int fileId, CancellationToken cancellationToken)
    {
        var file = await db.StoredFiles.SingleOrDefaultAsync(
            entry => entry.Id == fileId && entry.Status == StoredFileStatus.Deleting, cancellationToken);

        if (file is null)
        {
            return false;
        }

        // DeleteObject is idempotent. Keep the reservation if the request fails
        // because the remote outcome may be unknown.
        await store.DeleteAsync(file.ObjectKey, cancellationToken);
        db.StoredFiles.Remove(file);
        await db.SaveChangesAsync(cancellationToken);

        return true;
    }
}
