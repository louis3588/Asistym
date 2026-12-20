using AsistymBackend.Data;
using AsistymBackend.Service;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public sealed class AboutMeServiceTests
{
    [Fact]
    public async Task Create_trims_values_and_allows_a_null_description()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);

        var result = await service.CreateAsync(new AboutMeInput("  Our Founder  ", "   ", 0, true), default);

        Assert.Equal("Our Founder", result.Subheader);
        Assert.Null(result.Description);
        Assert.Equal(0, result.Position);
        Assert.True(result.IsPublic);
        Assert.NotEqual(DateTime.MinValue, result.CreatedAt);
        Assert.Equal(result.CreatedAt, result.UpdatedAt);
    }

    [Fact]
    public async Task New_passages_are_appended_without_a_limit()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);

        for (var index = 0; index < 8; index++)
            await service.CreateAsync(new AboutMeInput($"Passage {index}", "Content", 0, false), default);

        var records = await service.ListAsync(default);
        Assert.Equal(8, records.Count);
        Assert.Equal(Enumerable.Range(0, 8), records.Select(record => record.Position));
    }

    [Fact]
    public async Task Public_listing_excludes_private_passages_and_preserves_position_order()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        await service.CreateAsync(new AboutMeInput("Third", "Third", 2, true), default);
        await service.CreateAsync(new AboutMeInput("First", "First", 0, true), default);
        await service.CreateAsync(new AboutMeInput("Private", "Private", 1, false), default);

        var publicRecords = await service.ListPublicAsync(default);

        Assert.Equal(["Third", "First"], publicRecords.Select(record => record.Subheader));
    }

    [Fact]
    public async Task Reorder_updates_positions_and_updated_timestamps()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        var first = await service.CreateAsync(new AboutMeInput("First", "First", 0, true), default);
        var second = await service.CreateAsync(new AboutMeInput("Second", "Second", 0, true), default);
        var before = first.UpdatedAt;

        var result = await service.ReorderAsync(new AboutMeReorderInput([second.Id, first.Id]), default);

        Assert.NotNull(result);
        Assert.Equal([second.Id, first.Id], result!.Select(record => record.Id));
        Assert.True((await service.GetAsync(first.Id, default))!.UpdatedAt >= before);
        Assert.Equal(0, (await service.GetAsync(second.Id, default))!.Position);
    }

    [Fact]
    public async Task Reorder_rejects_duplicate_or_missing_ids_without_changing_data()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        var first = await service.CreateAsync(new AboutMeInput("First", "First", 0, true), default);
        var second = await service.CreateAsync(new AboutMeInput("Second", "Second", 0, true), default);

        Assert.Null(await service.ReorderAsync(new AboutMeReorderInput([first.Id, first.Id]), default));
        Assert.Equal([first.Id, second.Id], (await service.ListAsync(default)).Select(record => record.Id));
    }

    [Fact]
    public async Task Delete_compacts_the_remaining_positions()
    {
        await using var db = CreateDatabase();
        var service = new AboutMeService(db, TimeProvider.System);
        await service.CreateAsync(new AboutMeInput("First", "First", 0, true), default);
        var second = await service.CreateAsync(new AboutMeInput("Second", "Second", 0, true), default);
        await service.CreateAsync(new AboutMeInput("Third", "Third", 0, true), default);

        Assert.True(await service.DeleteAsync(second.Id, default));
        Assert.Equal([0, 1], (await service.ListAsync(default)).Select(record => record.Position));
    }

    [Theory]
    [InlineData(null, "description", false)]
    [InlineData("", "description", false)]
    [InlineData("Subheading", null, true)]
    [InlineData("Subheading", "", true)]
    public void Validates_required_subheading_and_optional_description(string? subheader, string? description, bool expected)
    {
        Assert.Equal(expected, AboutMeService.IsValid(new AboutMeInput(subheader, description, 0, false)));
    }

    [Fact]
    public void Rejects_values_over_configured_limits_and_negative_positions()
    {
        Assert.False(AboutMeService.IsValid(new AboutMeInput(new string('a', 281), "Description", 0, false)));
        Assert.False(AboutMeService.IsValid(new AboutMeInput("Subheading", new string('a', 3501), 0, false)));
        Assert.False(AboutMeService.IsValid(new AboutMeInput("Subheading", null, -1, false)));
    }

    private static AsistymDbContext CreateDatabase() => new(new DbContextOptionsBuilder<AsistymDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .Options);
}
