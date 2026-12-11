using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using AsistymBackend.Service.DTOs;
using Xunit;

namespace AsistymBackend.Tests;

public class AssessmentServiceTests
{
    private static AssessmentInput Input(DateOnly date) => new(date, 6, 5, 4, 7, 8, 3, 5, 6);

    [Fact]
    public void Requires_all_scores_and_valid_precision()
    {
        var input = Input(new DateOnly(2030, 1, 1));
        Assert.True(AssessmentService.IsValid(input));
        Assert.False(AssessmentService.IsValid(input with { PREOS = null }));
        Assert.False(AssessmentService.IsValid(input with { Physical = -1 }));
        Assert.False(AssessmentService.IsValid(input with { PREOS = 10.01m }));
        Assert.False(AssessmentService.IsValid(input with { Dietary = 2.123m }));
        Assert.False(AssessmentService.IsValid(input with { AssessmentDate = null }));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    [InlineData(7)]
    public void RejectsEachMissingScore(int index)
    {
        var input = Input(new DateOnly(2030, 1, 1));
        var incomplete = index switch
        {
            0 => input with { Physical = null },
            1 => input with { Dietary = null },
            2 => input with { Social = null },
            3 => input with { Emotional = null },
            4 => input with { Intellectual = null },
            5 => input with { Habitual = null },
            6 => input with { Financial = null },
            _ => input with { PREOS = null }
        };

        Assert.False(AssessmentService.IsValid(incomplete));
    }

    [Fact]
    public void AcceptsScoresAtBothBoundaries()
    {
        var input = new AssessmentInput(new DateOnly(2030, 1, 1), 0, 10, 0, 10, 0, 10, 0, 10);

        Assert.True(AssessmentService.IsValid(input));
    }

    [Fact]
    public async Task Records_dated_scores_only_for_existing_clients_and_rejects_duplicates()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.Users.Add(new User { Id = 1, Role = "Client" });
        await db.SaveChangesAsync();
        var service = new AssessmentService(db, TimeProvider.System);
        var input = Input(new DateOnly(2030, 1, 1));
        Assert.Equal("NotFound", await service.CreateAsync(2, input, default));
        Assert.Null(await service.CreateAsync(1, input, default));
        Assert.Equal("Duplicate", await service.CreateAsync(1, input, default));
        Assert.Single(await service.ListAsync(1, default));
        Assert.Empty(await service.ListAsync(2, default));
        Assert.Equal(6m, (await db.WellnessAssessments.SingleAsync()).PREOS);
    }

    [Fact]
    public async Task Client_history_is_chronological_private_and_excludes_preos()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.Users.AddRange(new User { Id = 1, Role = "Client" }, new User { Id = 2, Role = "Client" });
        await db.SaveChangesAsync();
        var service = new AssessmentService(db, TimeProvider.System);
        Assert.Null(await service.CreateAsync(1, Input(new DateOnly(2030, 2, 1)), default));
        Assert.Null(await service.CreateAsync(1, Input(new DateOnly(2030, 1, 1)) with { PREOS = 10 }, default));
        Assert.Null(await service.CreateAsync(2, Input(new DateOnly(2030, 3, 1)), default));

        var json = JsonSerializer.SerializeToElement(await service.ListClientAsync(1, default));
        Assert.Equal(2, json.GetArrayLength());
        Assert.Equal("2030-01-01", json[0].GetProperty("AssessmentDate").GetString());
        Assert.Equal(38m / 7m, json[0].GetProperty("Score").GetDecimal());
        Assert.False(json[0].TryGetProperty("PREOS", out _));
        Assert.False(json[0].TryGetProperty("Total", out _));
    }
}
