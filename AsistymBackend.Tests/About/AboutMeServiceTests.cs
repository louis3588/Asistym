using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public sealed class AboutMeServiceTests
{
    [Fact]
    public async Task Create_trims_values_and_returns_image_url()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);

        var result = await service.CreateAsync(new AboutMeInput("  About Daniel  ", "  A practical approach.  ", "  /images/daniel.jpg  ", false), default);

        Assert.Equal("About Daniel", result.Title);
        Assert.Equal("A practical approach.", result.Description);
        Assert.Equal("/images/daniel.jpg", result.ImageUrl);
        Assert.False(result.IsPinned);
        Assert.NotEqual(DateTime.MinValue, result.CreatedAt);
    }

    [Fact]
    public async Task Fifth_record_is_rejected_and_does_not_change_existing_records()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        for (var index = 0; index < AboutMeService.MaximumRecords; index++)
        {
            await service.CreateAsync(new AboutMeInput($"Draft {index}", "Content", null, false), default);
        }

        var exception = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.CreateAsync(new AboutMeInput("Extra", "Content", null, false), default));

        Assert.Contains("four", exception.Message);
        Assert.Equal(AboutMeService.MaximumRecords, await db.AboutAdminRecords.CountAsync());
    }

    [Fact]
    public async Task Pinning_a_new_record_unpins_the_previous_public_record()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        var first = await service.CreateAsync(new AboutMeInput("First", "First content", null, true), default);
        var second = await service.CreateAsync(new AboutMeInput("Second", "Second content", null, true), default);

        var pinned = await service.GetPinnedRecordAsync(default);
        var records = await db.AboutAdminRecords.OrderBy(record => record.Id).ToListAsync();

        Assert.Equal(second.Id, pinned!.Id);
        Assert.False(records.Single(record => record.Id == first.Id).IsPinned);
        Assert.True(records.Single(record => record.Id == second.Id).IsPinned);
    }

    [Fact]
    public async Task Updating_a_record_can_publish_or_unpublish_it()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        var first = await service.CreateAsync(new AboutMeInput("Draft", "Original", null, false), default);

        var published = await service.UpdateAsync(first.Id, new AboutMeInput("Published", "Updated", "/image.png", true), default);
        var unpublished = await service.UpdateAsync(first.Id, new AboutMeInput("Draft again", "Updated again", null, false), default);

        Assert.True(published!.IsPinned);
        Assert.Equal("/image.png", published.ImageUrl);
        Assert.False(unpublished!.IsPinned);
        Assert.Null(await service.GetPinnedRecordAsync(default));
    }

    [Fact]
    public async Task Delete_returns_false_for_unknown_id_and_removes_existing_record()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        var record = await service.CreateAsync(new AboutMeInput(null, "Content", null, false), default);

        Assert.False(await service.DeleteAsync(999, default));
        Assert.True(await service.DeleteAsync(record.Id, default));
        Assert.Empty(await service.ListAsync(default));
    }

    [Theory]
    [InlineData(null, "Valid description", true)]
    [InlineData("Title", "", false)]
    [InlineData("Title", null, false)]
    public void Validates_required_about_content(string? title, string? description, bool expected)
    {
        Assert.Equal(expected, AboutMeService.IsValid(new AboutMeInput(title, description, null, false)));
    }

    [Fact]
    public void Rejects_values_over_configured_limits()
    {
        Assert.False(AboutMeService.IsValid(new AboutMeInput(new string('a', 281), "Content", null, false)));
        Assert.False(AboutMeService.IsValid(new AboutMeInput("Title", new string('a', 4001), null, false)));
        Assert.False(AboutMeService.IsValid(new AboutMeInput("Title", "Content", new string('a', 255), false)));
    }

    private static AsistymDbContext CreateDatabase() => new(new DbContextOptionsBuilder<AsistymDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .Options);
}
