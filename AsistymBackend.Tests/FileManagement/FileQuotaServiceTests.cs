using AsistymBackend.Service;
using AsistymBackend.Data;
using AsistymBackend.Models;
using Amazon.S3.Model;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class FileQuotaServiceTests
{
    [Fact]
    public async Task AccountsForPendingFilesUntrackedObjectsAndLargerRemoteObjects()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.StoredFiles.AddRange(
            new StoredFile { ObjectKey = "files/pending", DisplayName = "Pending", ContentType = "application/octet-stream", SizeBytes = 10 },
            new StoredFile { ObjectKey = "files/changed", DisplayName = "Changed", ContentType = "application/octet-stream", SizeBytes = 20 });
        await db.SaveChangesAsync();

        var quota = new FileQuotaService(db, TimeProvider.System, new FakeStore());

        Assert.Equal(42, await quota.AccountedBytesAsync(default));
    }

    [Theory]
    [InlineData(0L, 9_500_000_000L, true)]
    [InlineData(9_499_999_999L, 1L, true)]
    [InlineData(9_500_000_000L, 1L, false)]
    [InlineData(1L, 9_500_000_000L, false)]
    [InlineData(-1L, 1L, false)]
    [InlineData(0L, 0L, false)]
    [InlineData(long.MaxValue, long.MaxValue, false)]
    public void ReservationsRespectTheExactQuotaWithoutOverflow(long usedBytes, long requestedBytes, bool expected)
    {
        Assert.Equal(expected, FileQuotaService.CanReserve(usedBytes, requestedBytes));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task InvalidObjectListingsFailClosed(bool duplicateObject)
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        var quota = new FileQuotaService(db, TimeProvider.System, new InvalidListingStore(duplicateObject));

        await Assert.ThrowsAsync<InvalidOperationException>(() => quota.AccountedBytesAsync(default));
    }

    private sealed class InvalidListingStore(bool duplicateObject) : IFileStore
    {
        public Task<ListObjectsV2Response> ListAsync(string? token, CancellationToken cancellationToken) =>
            Task.FromResult(duplicateObject
                ? new ListObjectsV2Response { S3Objects = [new S3Object { Key = "files/a", Size = 1 }, new S3Object { Key = "files/a", Size = 1 }] }
                : new ListObjectsV2Response { IsTruncated = true, NextContinuationToken = null });
        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class FakeStore : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? token, CancellationToken cancellationToken) =>
            Task.FromResult(token is null
                ? new ListObjectsV2Response { IsTruncated = true, NextContinuationToken = "next", S3Objects = [new S3Object { Key = "files/changed", Size = 27 }] }
                : new ListObjectsV2Response { IsTruncated = false, S3Objects = [new S3Object { Key = "files/untracked", Size = 5 }] });

        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
