using Amazon.S3.Model;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class FileReconciliationServiceTests
{
    [Fact]
    public async Task RejectsRepeatedContinuationTokensInsteadOfLoopingIndefinitely()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        var service = new FileReconciliationService(db, new RepeatingStore());

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.InspectAsync(default));
    }

    [Fact]
    public async Task ReportsMissingUntrackedAndSizeMismatchesAcrossPages()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.StoredFiles.AddRange(
            new StoredFile { ObjectKey = "files/missing", DisplayName = "Missing", ContentType = "application/octet-stream", SizeBytes = 10, Status = StoredFileStatus.Pending },
            new StoredFile { ObjectKey = "files/different", DisplayName = "Different", ContentType = "application/octet-stream", SizeBytes = 20 });
        await db.SaveChangesAsync();

        var service = new FileReconciliationService(db, new ListingStore());
        var issues = await service.InspectAsync(default);

        Assert.Contains(issues, issue => issue.ObjectKey == "files/missing" && issue.Issue == "Missing" && issue.Status == StoredFileStatus.Pending);
        Assert.Contains(issues, issue => issue.ObjectKey == "files/different" && issue.Issue == "Size mismatch" && issue.StorageBytes == 21);
        Assert.Contains(issues, issue => issue.ObjectKey == "files/untracked" && issue.Issue == "Untracked");
        Assert.Equal(3, issues.Count);
    }

    private sealed class ListingStore : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken)
        {
            return Task.FromResult(continuationToken is null
                ? new ListObjectsV2Response { IsTruncated = true, NextContinuationToken = "next", S3Objects = [new S3Object { Key = "files/different", Size = 21 }] }
                : new ListObjectsV2Response { IsTruncated = false, S3Objects = [new S3Object { Key = "files/untracked", Size = 5 }] });
        }

        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class RepeatingStore : IFileStore
    {
        public Task<string?> CalculateSha256Async(string objectKey, long expectedSize, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<long?> GetSizeAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<ListObjectsV2Response> ListAsync(string? continuationToken, CancellationToken cancellationToken) =>
            Task.FromResult(new ListObjectsV2Response { IsTruncated = true, NextContinuationToken = "same" });

        public Task UploadAsync(string objectKey, Stream contents, string contentType, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DeleteAsync(string objectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
