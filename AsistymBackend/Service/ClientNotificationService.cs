using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public sealed class ClientNotificationService(AsistymDbContext db, TimeProvider clock)
{
    public async Task<List<ClientNotificationResponse>> ListAsync(int clientId, CancellationToken token)
    {
        var notifications = await db.ClientNotifications.AsNoTracking()
            .Where(notification => notification.ClientId == clientId && notification.ClearedAt == null)
            .OrderByDescending(notification => notification.CreatedAt)
            .Take(50)
            .ToListAsync(token);

        return notifications.Select(notification => new ClientNotificationResponse(
            notification.Id,
            notification.Type.ToString(),
            notification.Title,
            notification.Detail,
            notification.Anchor,
            notification.CreatedAt)).ToList();
    }

    public async Task QueueAsync(int clientId, ClientNotificationType type, string title, string detail,
        string anchor, string sourceKey, CancellationToken token)
    {
        if (await db.ClientNotifications.AnyAsync(notification =>
                notification.ClientId == clientId && notification.Type == type && notification.SourceKey == sourceKey, token))
            return;

        db.ClientNotifications.Add(new ClientNotification
        {
            ClientId = clientId,
            Type = type,
            Title = title,
            Detail = detail,
            Anchor = anchor,
            SourceKey = sourceKey,
            CreatedAt = clock.GetUtcNow().UtcDateTime
        });
    }

    public async Task<int> ClearAsync(int clientId, int notificationId, CancellationToken token)
    {
        if (!db.Database.IsRelational())
        {
            var notification = await db.ClientNotifications.SingleOrDefaultAsync(item =>
                item.Id == notificationId && item.ClientId == clientId && item.ClearedAt == null, token);
            if (notification is null) return 0;
            notification.ClearedAt = clock.GetUtcNow().UtcDateTime;
            await db.SaveChangesAsync(token);
            return 1;
        }

        return await db.ClientNotifications
            .Where(notification => notification.Id == notificationId && notification.ClientId == clientId && notification.ClearedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(notification => notification.ClearedAt, clock.GetUtcNow().UtcDateTime), token);
    }

    public async Task<int> ClearAllAsync(int clientId, CancellationToken token)
    {
        if (!db.Database.IsRelational())
        {
            var notifications = await db.ClientNotifications
                .Where(notification => notification.ClientId == clientId && notification.ClearedAt == null)
                .ToListAsync(token);
            foreach (var notification in notifications) notification.ClearedAt = clock.GetUtcNow().UtcDateTime;
            await db.SaveChangesAsync(token);
            return notifications.Count;
        }

        return await db.ClientNotifications
            .Where(notification => notification.ClientId == clientId && notification.ClearedAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(notification => notification.ClearedAt, clock.GetUtcNow().UtcDateTime), token);
    }
}

public sealed record ClientNotificationResponse(
    int Id,
    string Type,
    string Title,
    string Detail,
    string Anchor,
    DateTime CreatedAt);
