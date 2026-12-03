using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class FileAccessServiceTests
{
    [Fact]
    public async Task Client_access_is_scoped_and_download_permission_is_enforced()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;

        await using var db = new AsistymDbContext(options);
        db.StoredFiles.Add(new StoredFile
        {
            Id = 1,
            ObjectKey = "files/example",
            DisplayName = "Example",
            ContentType = "application/pdf",
            SizeBytes = 100,
            Status = StoredFileStatus.Ready,
            Access = [new StoredFileAccess { ClientId = 10, CanDownload = false }]
        });
        await db.SaveChangesAsync();

        var service = new FileAccessService(db);

        Assert.NotNull(await service.FindForClientAsync(1, 10, false, default));
        Assert.Null(await service.FindForClientAsync(1, 10, true, default));
        Assert.Null(await service.FindForClientAsync(1, 11, false, default));
        Assert.Empty(await service.ListForClientAsync(11, default));

        var file = await db.StoredFiles.SingleAsync();
        file.Status = StoredFileStatus.Pending;
        await db.SaveChangesAsync();

        Assert.Null(await service.FindForClientAsync(1, 10, false, default));
    }
}
