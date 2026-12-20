using System.Security.Claims;
using AsistymBackend.Service;
using Microsoft.AspNetCore.Antiforgery;

namespace AsistymBackend.Security;

public static class NotificationEndpoints
{
    public static void MapNotificationEndpoints(this WebApplication app)
    {
        var client = app.MapGroup("/api/client/notifications").RequireAuthorization("Client");

        client.MapGet("/", async (HttpContext context, ClientNotificationService notifications, CancellationToken token) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return CurrentClient(context) is int id
                ? Results.Ok(await notifications.ListAsync(id, token))
                : Results.Unauthorized();
        });

        client.MapPost("/{notificationId:int}/clear", async (int notificationId, HttpContext context,
            ClientNotificationService notifications, IAntiforgery csrf, CancellationToken token) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (CurrentClient(context) is not int id) return Results.Unauthorized();
            return await notifications.ClearAsync(id, notificationId, token) == 1
                ? Results.NoContent()
                : Results.NotFound();
        });

        client.MapPost("/clear", async (HttpContext context, ClientNotificationService notifications,
            IAntiforgery csrf, CancellationToken token) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (CurrentClient(context) is not int id) return Results.Unauthorized();
            await notifications.ClearAllAsync(id, token);
            return Results.NoContent();
        });
    }

    private static int? CurrentClient(HttpContext context) =>
        int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) && id > 0 ? id : null;

    private static async Task<bool> ValidCsrf(HttpContext context, IAntiforgery csrf)
    {
        try { await csrf.ValidateRequestAsync(context); return true; }
        catch (AntiforgeryValidationException) { return false; }
    }
}
