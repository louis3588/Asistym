using System.Security.Claims;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public sealed class ClientProfileTests
{
    [Fact]
    public async Task Incomplete_client_gets_one_setup_task_when_work_is_initialised()
    {
        await using var db = CreateDatabase();
        db.Users.Add(Client(1));
        await db.SaveChangesAsync();
        var service = new ProfileService(db);

        await service.EnsureProfileSetupTaskAsync(1);
        await service.EnsureProfileSetupTaskAsync(1);

        var task = await db.ClientTasks.SingleAsync();
        Assert.Equal(ProfileService.ProfileSetupTaskTitle, task.Title);
        Assert.Null(task.CompletedAt);
    }

    [Fact]
    public async Task Saving_city_and_birth_date_completes_the_setup_task()
    {
        await using var db = CreateDatabase();
        db.Users.Add(Client(1));
        await db.SaveChangesAsync();
        var service = new ProfileService(db);
        await service.EnsureProfileSetupTaskAsync(1);

        var result = await service.UpdateUserProfile(
            Principal("1", "Client"),
            new ClientProfileInput("  Cardiff ", new DateTime(1990, 5, 6), null));

        Assert.True(result.IsSuccess);
        Assert.True(result.Value!.IsProfileComplete);
        Assert.Equal("Cardiff", result.Value.City);
        Assert.NotNull(await db.ClientTasks.SingleAsync(task => task.CompletedAt != null));
    }

    [Theory]
    [InlineData("http://res.cloudinary.com/demo/image/upload/profile.jpg")]
    [InlineData("https://example.com/profile.jpg")]
    public async Task Rejects_profile_images_that_are_not_https_cloudinary_urls(string imageUrl)
    {
        await using var db = CreateDatabase();
        db.Users.Add(Client(1));
        await db.SaveChangesAsync();
        var service = new ProfileService(db);

        var result = await service.UpdateUserProfile(
            Principal("1", "Client"),
            new ClientProfileInput("Cardiff", new DateTime(1990, 5, 6), imageUrl));

        Assert.False(result.IsSuccess);
    }

    [Fact]
    public async Task Rejects_future_birth_dates_and_non_clients()
    {
        await using var db = CreateDatabase();
        db.Users.AddRange(Client(1), new User { Id = 2, Role = "Admin", FirstName = "Admin" });
        await db.SaveChangesAsync();
        var service = new ProfileService(db);

        var future = await service.UpdateUserProfile(
            Principal("1", "Client"),
            new ClientProfileInput("Cardiff", DateTime.UtcNow.AddDays(1), null));
        var admin = await service.UpdateUserProfile(
            Principal("2", "Admin"),
            new ClientProfileInput("Cardiff", new DateTime(1990, 5, 6), null));

        Assert.False(future.IsSuccess);
        Assert.False(admin.IsSuccess);
    }

    private static User Client(int id) => new()
    {
        Id = id,
        Role = "Client",
        FirstName = "Client",
        Email = $"client{id}@example.invalid"
    };

    private static ClaimsPrincipal Principal(string id, string role) => new(new ClaimsIdentity(
        [new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Role, role)], "test"));

    private static AsistymDbContext CreateDatabase() => new(new DbContextOptionsBuilder<AsistymDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .Options);
}
