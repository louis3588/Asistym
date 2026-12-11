using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileQuotaService(AsistymDbContext db, TimeProvider timeProvider, IFileStore store) : IFileQuotaService
{
    public const long LimitBytes = 9_500_000_000;

    // All upload reservations must acquire this transaction-scoped lock before
    // calculating usage. Pending and deleting objects remain counted until their
    // absence from object storage has been confirmed.
    private const long QuotaLock = 4_713_940_021;

    public async Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(displayName) || displayName.Length > 255 ||
            string.IsNullOrWhiteSpace(contentType) || contentType.Length > 128 ||
            sizeBytes <= 0 || sizeBytes > LimitBytes)
        {
            throw new ArgumentException("Invalid file metadata.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock({QuotaLock})", cancellationToken);

        var usedBytes = await AccountedBytesAsync(cancellationToken);

        if (!CanReserve(usedBytes, sizeBytes))
        {
            await transaction.RollbackAsync(cancellationToken);
            return null;
        }

        var storedFile = new StoredFile
        {
            ObjectKey = $"files/{Guid.NewGuid():N}",
            DisplayName = displayName.Trim(),
            ContentType = contentType,
            SizeBytes = sizeBytes,
            CreatedAt = timeProvider.GetUtcNow().UtcDateTime,
            UploadLeaseId = Guid.NewGuid(),
            UploadLeaseExpiresAt = timeProvider.GetUtcNow().UtcDateTime.AddMinutes(30),
            Status = StoredFileStatus.Pending
        };

        db.StoredFiles.Add(storedFile);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return storedFile;
    }

    public static bool CanReserve(long usedBytes, long requestedBytes)
    {
        return usedBytes >= 0 && requestedBytes > 0 &&
               requestedBytes <= LimitBytes && usedBytes <= LimitBytes - requestedBytes;
    }

    public async Task<long> AccountedBytesAsync(CancellationToken cancellationToken)
    {
        var tracked = await db.StoredFiles.AsNoTracking()
            .Select(file => new { file.ObjectKey, file.SizeBytes })
            .ToDictionaryAsync(file => file.ObjectKey, file => file.SizeBytes, cancellationToken);

        var total = tracked.Values.Aggregate(0L, AddCapped);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var tokens = new HashSet<string>(StringComparer.Ordinal);
        string? continuationToken = null;

        do
        {
            var page = await store.ListAsync(continuationToken, cancellationToken);

            foreach (var item in page.S3Objects)
            {
                if (!seen.Add(item.Key) || item.Size < 0)
                    throw new InvalidOperationException("R2 returned an invalid object listing.");

                if (!tracked.TryGetValue(item.Key, out var recordedBytes))
                    total = AddCapped(total, item.Size);
                else if (item.Size > recordedBytes)
                    total = AddCapped(total, item.Size - recordedBytes);
            }

            continuationToken = page.IsTruncated ? page.NextContinuationToken : null;
            if (page.IsTruncated && (string.IsNullOrEmpty(continuationToken) || !tokens.Add(continuationToken)))
                throw new InvalidOperationException("R2 returned an invalid continuation token.");
        } while (continuationToken is not null);

        return total;
    }

    private static long AddCapped(long total, long value)
    {
        if (value < 0) throw new InvalidOperationException("A file has an invalid size.");
        return value > LimitBytes - Math.Min(total, LimitBytes) ? LimitBytes + 1 : total + value;
    }
}
