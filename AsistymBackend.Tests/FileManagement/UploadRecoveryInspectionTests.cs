using Amazon.S3.Model;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class UploadRecoveryInspectionTests
{
    [Fact]
    public async Task UnconfirmedWriteCannotBeFinalisedEvenIfObjectMatches()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        var leaseId = Guid.NewGuid();
        db.StoredFiles.Add(new StoredFile { Id = 1, ObjectKey = "files/test", DisplayName = "test", ContentType = "application/octet-stream", SizeBytes = 10, ContentSha256 = "checksum", Status = StoredFileStatus.Recovering, UploadLeaseId = leaseId, UploadLeaseExpiresAt = DateTime.UtcNow.AddMinutes(5), UploadWriteConfirmed = false });
        await db.SaveChangesAsync();

        var service = new FileRecoveryService(db, new SizeStore(10));

        Assert.False(await service.TryFinaliseConfirmedUploadAsync(1, leaseId, default));
        Assert.Equal(StoredFileStatus.Recovering, (await db.StoredFiles.SingleAsync()).Status);
    }

    [Theory]
    [InlineData(null, UploadObjectOutcome.Missing)]
    [InlineData(9L, UploadObjectOutcome.SizeMismatch)]
    [InlineData(10L, UploadObjectOutcome.MatchingChecksum)]
    public async Task InspectionDoesNotReleaseReservations(long? remoteSize, UploadObjectOutcome expected)
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        var leaseId = Guid.NewGuid();
        db.StoredFiles.Add(new StoredFile { Id = 1, ObjectKey = "files/test", DisplayName = "test", ContentType = "application/octet-stream", SizeBytes = 10, ContentSha256 = "checksum", Status = StoredFileStatus.Recovering, UploadLeaseId = leaseId, UploadLeaseExpiresAt = DateTime.UtcNow.AddMinutes(5) });
        await db.SaveChangesAsync();

        var service = new FileRecoveryService(db, new SizeStore(remoteSize));

        Assert.Equal(expected, await service.InspectClaimedUploadAsync(1, leaseId, default));
        Assert.Equal(StoredFileStatus.Recovering, (await db.StoredFiles.SingleAsync()).Status);
        Assert.Equal(UploadObjectOutcome.LeaseLost, await service.InspectClaimedUploadAsync(1, Guid.NewGuid(), default));
    }

    [Theory]
    [InlineData(null, "checksum", UploadObjectOutcome.MissingChecksum)]
    [InlineData("expected", "different", UploadObjectOutcome.ChecksumMismatch)]
    [InlineData("expected", null, UploadObjectOutcome.ChecksumMismatch)]
    public async Task InspectionKeepsReservationWhenChecksumIsMissingOrDoesNotMatch(string? recorded, string? actual, UploadObjectOutcome expected)
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        var lease = Guid.NewGuid();
        db.StoredFiles.Add(new StoredFile { Id = 1, ObjectKey = "files/test", DisplayName = "test", ContentType = "application/octet-stream",
            SizeBytes = 10, ContentSha256 = recorded, UploadWriteConfirmed = true, Status = StoredFileStatus.Recovering, UploadLeaseId = lease,
            UploadLeaseExpiresAt = DateTime.UtcNow.AddMinutes(5) });
        await db.SaveChangesAsync();
        var service = new FileRecoveryService(db, new ChecksumStore(actual));

        Assert.Equal(expected, await service.InspectClaimedUploadAsync(1, lease, default));
        Assert.False(await service.TryFinaliseConfirmedUploadAsync(1, lease, default));
        Assert.Equal(StoredFileStatus.Recovering, (await db.StoredFiles.SingleAsync()).Status);
    }

    private sealed class ChecksumStore(string? checksum) : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => Task.FromResult(checksum);
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => Task.FromResult<long?>(10);
        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class SizeStore(long? size) : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => Task.FromResult<string?>("checksum");
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => Task.FromResult(size);
        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
