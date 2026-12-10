using System.Security.Claims;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests;

public class ClientOwnershipTests
{
    [Fact]
    public async Task Profile_uses_authenticated_identity_and_rejects_other_roles()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.Users.AddRange(new User { Id = 1, FirstName = "First" }, new User { Id = 2, FirstName = "Second" });
        await db.SaveChangesAsync();
        var service = new ProfileService(db);
        var client = Principal("1", "Client");
        var result = await service.GetUserProfile(client);
        Assert.True(result.IsSuccess);
        Assert.Equal(1, result.Value!.Id);
        Assert.False((await service.GetUserProfile(Principal("2", "Admin"))).IsSuccess);
        Assert.False((await service.GetUserProfile(new ClaimsPrincipal())).IsSuccess);
    }

    private static ClaimsPrincipal Principal(string id, string role) => new(new ClaimsIdentity(
        new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Role, role) }, "test"));
}
