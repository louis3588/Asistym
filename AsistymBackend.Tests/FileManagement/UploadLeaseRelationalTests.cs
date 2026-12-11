using Amazon.S3.Model;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class UploadLeaseRelationalTests
{
    [Theory]
    [InlineData(true, "matching", true)]
    [InlineData(false, "matching", false)]
    [InlineData(true, "different", false)]
    public async Task RecoveryFinalisesOnlyConfirmedWritesWithMatchingContent(bool confirmed, string remoteChecksum, bool expected)
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseSqlite(connection).Options;
        var now = DateTime.UtcNow;
        await using var db = new AsistymDbContext(options);
        await db.Database.EnsureCreatedAsync();
        var originalLease = Guid.NewGuid();
        db.StoredFiles.Add(new StoredFile
        {
            ObjectKey = "files/test", DisplayName = "Test", ContentType = "application/octet-stream",
            SizeBytes = 5, ContentSha256 = "matching", UploadWriteConfirmed = confirmed,
            Status = StoredFileStatus.Pending, UploadLeaseId = originalLease,
            UploadLeaseExpiresAt = now.AddMinutes(-1), CreatedAt = now.AddHours(-1)
        });
        await db.SaveChangesAsync();
        var service = new FileRecoveryService(db, new ChecksumStore(remoteChecksum));

        var lease = await service.TryClaimExpiredUploadAsync(1, now, default);
        Assert.NotNull(lease);
        Assert.Equal(expected, await service.TryFinaliseConfirmedUploadAsync(1, lease.Value, default));
        db.ChangeTracker.Clear();
        var file = await db.StoredFiles.SingleAsync();
        Assert.Equal(expected ? StoredFileStatus.Ready : StoredFileStatus.Recovering, file.Status);
        Assert.Equal(expected ? null : lease, file.UploadLeaseId);
        Assert.Equal(5, file.SizeBytes);
    }

    [Fact]
    public async Task ClaimedLeaseRejectsASecondClaimAndAStaleUploadCompletion()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseSqlite(connection).Options;
        var now = DateTime.UtcNow;
        var oldLease = Guid.NewGuid();

        await using (var setup = new AsistymDbContext(options))
        {
            await setup.Database.EnsureCreatedAsync();
            setup.StoredFiles.Add(new StoredFile
            {
                ObjectKey = "files/test", DisplayName = "Test", ContentType = "application/octet-stream",
                SizeBytes = 5, Status = StoredFileStatus.Pending, UploadLeaseId = oldLease,
                UploadLeaseExpiresAt = now.AddMinutes(-1), CreatedAt = now.AddHours(-1)
            });
            await setup.SaveChangesAsync();
        }

        await using var uploading = new AsistymDbContext(options);
        var staleFile = await uploading.StoredFiles.SingleAsync();
        await using var recovering = new AsistymDbContext(options);
        var recovery = new FileRecoveryService(recovering, new UnusedStore());

        var claimedLease = await recovery.TryClaimExpiredUploadAsync(staleFile.Id, now, default);
        Assert.NotNull(claimedLease);
        Assert.NotEqual(oldLease, claimedLease);
        Assert.Null(await recovery.TryClaimExpiredUploadAsync(staleFile.Id, now, default));

        staleFile.Status = StoredFileStatus.Ready;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => uploading.SaveChangesAsync());

        await using var verification = new AsistymDbContext(options);
        var retained = await verification.StoredFiles.SingleAsync();
        Assert.Equal(StoredFileStatus.Recovering, retained.Status);
        Assert.Equal(claimedLease, retained.UploadLeaseId);
        Assert.Equal(5, retained.SizeBytes);
    }

    private sealed class UnusedStore : IFileStore
    {
        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class ChecksumStore(string checksum) : IFileStore
    {
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => Task.FromResult<long?>(5);
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => Task.FromResult<string?>(checksum);
        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
