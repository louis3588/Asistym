using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class FileTransferService(AsistymDbContext db, IFileQuotaService quota, IFileStore store, TimeProvider? timeProvider = null, IUploadLeaseHeartbeat? heartbeat = null)
{
    public async Task<StoredFile?> UploadAsync(string displayName, string contentType, Stream contents,
        long sizeBytes, CancellationToken cancellationToken, string? originalFileName = null)
    {
        var safeFileName = Path.GetFileName((originalFileName ?? displayName).Replace('\\', '/'));
        if (string.IsNullOrWhiteSpace(safeFileName) || safeFileName.Length > 255 || safeFileName.Any(char.IsControl))
        {
            throw new ArgumentException("Invalid original file name.");
        }

        if (!contents.CanSeek || contents.Length - contents.Position != sizeBytes)
        {
            throw new ArgumentException("The upload length does not match the received file.");
        }

        var startPosition = contents.Position;
        var checksum = await System.Security.Cryptography.SHA256.HashDataAsync(contents, cancellationToken);
        contents.Position = startPosition;

        var file = await quota.ReserveAsync(displayName, contentType, sizeBytes, cancellationToken);

        if (file is null)
        {
            return null;
        }

        file.OriginalFileName = safeFileName;
        file.ContentSha256 = Convert.ToHexStringLower(checksum);
        await db.SaveChangesAsync(cancellationToken);

        var leaseId = file.UploadLeaseId;
        if (leaseId is null) throw new InvalidOperationException("The upload has no lease.");

        using var uploadCancellation = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        var renewal = heartbeat?.MaintainAsync(file.Id, leaseId.Value, uploadCancellation);

        // Preserve the reservation on every failure: the remote write may have
        // succeeded even when its response was lost.
        try
        {
            await store.UploadAsync(file.ObjectKey, contents, contentType, uploadCancellation.Token);
        }
        finally
        {
            uploadCancellation.Cancel();
            if (renewal is not null) await renewal;
        }

        if (contents.Position != contents.Length)
        {
            throw new InvalidOperationException("The upload did not consume the complete file.");
        }

        await db.Entry(file).ReloadAsync(cancellationToken);

        if (file.Status != StoredFileStatus.Pending || file.UploadLeaseId != leaseId || file.UploadLeaseExpiresAt is null ||
            file.UploadLeaseExpiresAt <= (timeProvider ?? TimeProvider.System).GetUtcNow().UtcDateTime)
        {
            throw new InvalidOperationException("The upload lease has expired and requires recovery.");
        }

        // Persist confirmation separately. If finalisation fails, recovery can
        // distinguish a completed request from an ambiguous network failure.
        file.UploadWriteConfirmed = true;
        await db.SaveChangesAsync(cancellationToken);

        file.Status = StoredFileStatus.Ready;
        file.UploadLeaseId = null;
        file.UploadLeaseExpiresAt = null;
        await db.SaveChangesAsync(cancellationToken);

        return file;
    }

    public async Task<bool> DeleteAsync(int fileId, CancellationToken cancellationToken)
    {
        var file = await db.StoredFiles.SingleOrDefaultAsync(entry => entry.Id == fileId, cancellationToken);

        if (file is null || (file.Status != StoredFileStatus.Ready && file.Status != StoredFileStatus.Deleting))
        {
            return false;
        }

        file.Status = StoredFileStatus.Deleting;
        await db.SaveChangesAsync(cancellationToken);

        // The scheduled recovery job performs the remote deletion. The record
        // continues to count towards quota until that deletion has succeeded.
        return true;
    }
}
