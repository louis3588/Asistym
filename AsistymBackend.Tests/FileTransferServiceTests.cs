using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class FileTransferServiceTests
{
    private static AsistymDbContext CreateDatabase() => new(new DbContextOptionsBuilder<AsistymDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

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
        Assert.Equal(3, store.UploadedBytes);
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
    public async Task FailedDeletionKeepsDeletingReservation()
    {
        await using var db = CreateDatabase();
        db.StoredFiles.Add(new StoredFile { Id = 1, ObjectKey = "files/test", DisplayName = "Notes", ContentType = "application/octet-stream", SizeBytes = 3, Status = StoredFileStatus.Ready });
        await db.SaveChangesAsync();
        var service = new FileTransferService(db, new FakeQuota(db), new FakeStore { FailDelete = true });

        await Assert.ThrowsAsync<IOException>(() => service.DeleteAsync(1, default));

        Assert.Equal(StoredFileStatus.Deleting, (await db.StoredFiles.SingleAsync()).Status);
    }

    private sealed class FakeQuota(AsistymDbContext db) : IFileQuotaService
    {
        public async Task<StoredFile?> ReserveAsync(string displayName, string contentType, long sizeBytes, CancellationToken cancellationToken)
        {
            var file = new StoredFile { ObjectKey = "files/test", DisplayName = displayName, ContentType = contentType, SizeBytes = sizeBytes, Status = StoredFileStatus.Pending };
            db.StoredFiles.Add(file);
            await db.SaveChangesAsync(cancellationToken);
            return file;
        }
    }

    private sealed class FakeStore : IFileStore
    {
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
