using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AsistymBackend.Tests.Notifications;

public class ClientNotificationServiceTests
{
    [Fact]
    public async Task Queues_each_source_once_and_lists_only_active_notifications()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.Users.Add(new User { Id = 1, Role = "Client" });
        await db.SaveChangesAsync();
        var service = new ClientNotificationService(db, TimeProvider.System);

        await service.QueueAsync(1, ClientNotificationType.TaskAssigned, "New task", "Complete your task.", "#client-tasks-heading", "task:42", default);
        await db.SaveChangesAsync();
        await service.QueueAsync(1, ClientNotificationType.TaskAssigned, "New task", "Complete your task.", "#client-tasks-heading", "task:42", default);
        await db.SaveChangesAsync();

        var notifications = await service.ListAsync(1, default);

        Assert.Single(notifications);
        Assert.Equal("TaskAssigned", notifications[0].Type);
        Assert.Equal("#client-tasks-heading", notifications[0].Anchor);
    }

    [Fact]
    public async Task Clearing_is_scoped_to_the_owning_client_and_removes_it_from_the_queue()
    {
        var options = new DbContextOptionsBuilder<AsistymDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new AsistymDbContext(options);
        db.Users.AddRange(new User { Id = 1, Role = "Client" }, new User { Id = 2, Role = "Client" });
        db.ClientNotifications.Add(new ClientNotification
        {
            ClientId = 1,
            Type = ClientNotificationType.CallRequestStatus,
            Title = "Call updated",
            Detail = "Your request was updated.",
            Anchor = "#client-call-requests-heading",
            SourceKey = "call-request:5:Declined",
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();
        var service = new ClientNotificationService(db, TimeProvider.System);
        var id = (await service.ListAsync(1, default))[0].Id;

        Assert.Equal(0, await service.ClearAsync(2, id, default));
        Assert.Equal(1, await service.ClearAsync(1, id, default));
        Assert.Empty(await service.ListAsync(1, default));
    }
}
