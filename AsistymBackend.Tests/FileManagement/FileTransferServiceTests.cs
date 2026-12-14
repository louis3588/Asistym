using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class FileTransferServiceTests
{
    private static AsistymDbContext CreateDatabase() => new(new DbContextOptionsBuilder<AsistymDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    [Fact]
    public async Task IncorrectUploadLengthDoesNotCreateReservation()
    {
        await using var db = CreateDatabase();
        var store = new FakeStore();
        var service = new FileTransferService(db, new FakeQuota(db), store);
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        await Assert.ThrowsAsync<ArgumentException>(() => service.UploadAsync("Notes", "application/octet-stream", contents, 2, default));

        Assert.Empty(await db.StoredFiles.ToListAsync());
        Assert.Equal(0, store.UploadedBytes);
    }

    [Fact]
    public async Task SuccessfulUploadMarksReservationReady()
    {
        await using var db = CreateDatabase();
        var store = new FakeStore();
        var service = new FileTransferService(db, new FakeQuota(db), store);
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        var file = await service.UploadAsync("Notes", "application/octet-stream", contents, 3, default);

        Assert.NotNull(file);
        Assert.Equal(StoredFileStatus.Ready, (await db.StoredFiles.SingleAsync()).Status);
        Assert.Equal("039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81", file!.ContentSha256);
        Assert.Equal(3, store.UploadedBytes);
    }

    [Fact]
    public async Task UploadKeepsOnlyTheOriginalFileNameSeparatelyFromDisplayName()
    {
        await using var db = CreateDatabase();
        var service = new FileTransferService(db, new FakeQuota(db), new FakeStore());
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        var file = await service.UploadAsync("Wellness guide", "application/octet-stream", contents, 3, default, @"C:\private\guide.docx");

        Assert.NotNull(file);
        Assert.Equal("Wellness guide", file.DisplayName);
        Assert.Equal("guide.docx", file.OriginalFileName);
        Assert.Equal("files/test", file.ObjectKey);
    }

    [Fact]
    public async Task FailedUploadKeepsPendingReservation()
    {
        await using var db = CreateDatabase();
        var service = new FileTransferService(db, new FakeQuota(db), new FakeStore { FailUpload = true });
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        await Assert.ThrowsAsync<IOException>(() => service.UploadAsync("Notes", "application/octet-stream", contents, 3, default));

        Assert.Equal(StoredFileStatus.Pending, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Fact]
    public async Task ExpiredLeaseCannotMarkAnUploadedFileReady()
    {
        await using var db = CreateDatabase();
        var service = new FileTransferService(db, new FakeQuota(db, expired: true), new FakeStore());
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.UploadAsync("Notes", "application/octet-stream", contents, 3, default));

        Assert.Equal(StoredFileStatus.Pending, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Fact]
    public async Task LostLeaseCancelsTransferAndPreservesReservation()
    {
        await using var db = CreateDatabase();
        var service = new FileTransferService(db, new FakeQuota(db), new FakeStore(), heartbeat: new LostLeaseHeartbeat());
        await using var contents = new MemoryStream(new byte[] { 1, 2, 3 });

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.UploadAsync("Notes", "application/octet-stream", contents, 3, default));

        Assert.Equal(StoredFileStatus.Pending, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Fact]
    public async Task RequestingDeletionKeepsTheReservationUntilRecovery()
    {
        await using var db = CreateDatabase();
        db.StoredFiles.Add(new StoredFile { Id = 1, ObjectKey = "files/test", DisplayName = "Notes", ContentType = "application/octet-stream", SizeBytes = 3, Status = StoredFileStatus.Ready });
        await db.SaveChangesAsync();
        var service = new FileTransferService(db, new FakeQuota(db), new FakeStore { FailDelete = true });

        Assert.True(await service.DeleteAsync(1, default));

        Assert.Equal(StoredFileStatus.Deleting, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Fact]
    public async Task RecoveryRetriesDeletingFilesWithoutRemovingPendingUploads()
    {
        await using var db = CreateDatabase();
        db.StoredFiles.AddRange(
            new StoredFile { Id = 1, ObjectKey = "files/deleting", DisplayName = "Deleting", ContentType = "application/octet-stream", SizeBytes = 3, Status = StoredFileStatus.Deleting },
            new StoredFile { Id = 2, ObjectKey = "files/pending", DisplayName = "Pending", ContentType = "application/octet-stream", SizeBytes = 3, Status = StoredFileStatus.Pending });
        await db.SaveChangesAsync();

        var failingRecovery = new FileRecoveryService(db, new FakeStore { FailDelete = true });
        await Assert.ThrowsAsync<IOException>(() => failingRecovery.RetryDeletionAsync(1, default));
        Assert.Equal(StoredFileStatus.Deleting, (await db.StoredFiles.SingleAsync(file => file.Id == 1)).Status);

        var recovery = new FileRecoveryService(db, new FakeStore());
        Assert.False(await recovery.RetryDeletionAsync(2, default));
        Assert.True(await recovery.RetryDeletionAsync(1, default));
        Assert.Equal(StoredFileStatus.Pending, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Fact]
    public async Task LeaseRenewalRejectsNonUtcTimeAndEmptyLease()
    {
        await using var db = CreateDatabase();
        var recovery = new FileRecoveryService(db, new FakeStore());

        await Assert.ThrowsAsync<ArgumentException>(() => recovery.TryRenewUploadLeaseAsync(1, Guid.NewGuid(), DateTime.SpecifyKind(DateTime.UtcNow, DateTimeKind.Unspecified), default));
        await Assert.ThrowsAsync<ArgumentException>(() => recovery.TryRenewUploadLeaseAsync(1, Guid.Empty, DateTime.UtcNow, default));
    }

    [Fact]
    public async Task PendingUploadsOlderThanOneDayAreMarkedForDeletionAndReleasedFromTheirLease()
    {
        await using var db = CreateDatabase();
        var now = new DateTime(2026, 12, 13, 12, 0, 0, DateTimeKind.Utc);
        var staleLease = Guid.NewGuid();
        db.StoredFiles.AddRange(
            new StoredFile
            {
                Id = 1,
                ObjectKey = "files/stale",
                DisplayName = "Stale",
                ContentType = "application/octet-stream",
                SizeBytes = 3,
                Status = StoredFileStatus.Pending,
                CreatedAt = now.AddDays(-1),
                UploadLeaseId = staleLease,
                UploadLeaseExpiresAt = now.AddMinutes(10)
            },
            new StoredFile
            {
                Id = 2,
                ObjectKey = "files/recent",
                DisplayName = "Recent",
                ContentType = "application/octet-stream",
                SizeBytes = 3,
                Status = StoredFileStatus.Pending,
                CreatedAt = now.AddDays(-1).AddTicks(1),
                UploadLeaseId = Guid.NewGuid(),
                UploadLeaseExpiresAt = now.AddMinutes(10)
            });
        await db.SaveChangesAsync();

        var marked = await new FileRecoveryService(db, new FakeStore())
            .MarkStalePendingUploadsForDeletionAsync(now, default);

        Assert.Equal(1, marked);
        var files = await db.StoredFiles.OrderBy(file => file.Id).ToListAsync();
        Assert.Equal(StoredFileStatus.Deleting, files[0].Status);
        Assert.Null(files[0].UploadLeaseId);
        Assert.Null(files[0].UploadLeaseExpiresAt);
        Assert.Equal(StoredFileStatus.Pending, files[1].Status);
        Assert.NotNull(files[1].UploadLeaseId);
    }

    private sealed class FakeQuota(AsistymDbContext db, bool expired = false) : IFileQuotaService
    {
        public async Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken)
        {
            var file = new StoredFile { ObjectKey = "files/test", DisplayName = displayName, ContentType = contentType, SizeBytes = sizeBytes, Status = StoredFileStatus.Pending, UploadLeaseId = Guid.NewGuid(), UploadLeaseExpiresAt = DateTime.UtcNow.AddMinutes(expired ? -1 : 30) };
            db.StoredFiles.Add(file);
            await db.SaveChangesAsync(cancellationToken);
            return file;
        }
    }

    private sealed class LostLeaseHeartbeat : IUploadLeaseHeartbeat
    {
        public Task MaintainAsync(int fileId, Guid leaseId, CancellationTokenSource uploadCancellation)
        {
            uploadCancellation.Cancel();
            return Task.FromException(new InvalidOperationException("Lease lost"));
        }
    }

    private sealed class FakeStore : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public bool FailUpload { get; init; }
        public bool FailDelete { get; init; }
        public long UploadedBytes { get; private set; }

        public async Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken)
        {
            if (FailUpload) throw new IOException("Simulated upload failure");
            using var output = new MemoryStream();
            await contents.CopyToAsync(output, cancellationToken);
            UploadedBytes = output.Length;
        }

        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken)
        {
            if (FailDelete) throw new IOException("Simulated delete failure");
            return Task.CompletedTask;
        }

        public Task<Amazon.S3.Model.ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) =>
            Task.FromResult(new Amazon.S3.Model.ListObjectsV2Response());
    }
}
