using AsistymBackend.Service;
using AsistymBackend.Service.DTOs;
using Microsoft.AspNetCore.Antiforgery;

namespace AsistymBackend.Security;

public static class ProfileEndpoints
{
    public static void MapProfileEndpoints(this WebApplication app)
    {
        var client = app.MapGroup("/api/client/profile").RequireAuthorization("Client");

        client.MapGet("/", async (ProfileService service, HttpContext context, CancellationToken cancellationToken) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await service.GetUserProfile(context.User);
            return result.IsSuccess ? Results.Ok(result.Value) : Results.Unauthorized();
        });

        client.MapGet("/cloudinary-config", (IConfiguration configuration) =>
        {
            var cloudName = configuration["CLOUDINARY_CLOUDNAME"];
            var uploadPreset = configuration["CLOUDINARY_UPLOADPRESET"];
            return Results.Ok(new
            {
                cloudName,
                uploadPreset,
                configured = !string.IsNullOrWhiteSpace(cloudName) && !string.IsNullOrWhiteSpace(uploadPreset)
            });
        });

        client.MapPut("/", async (ClientProfileInput input, ProfileService service, HttpContext context,
            IAntiforgery csrf, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf))
                return Results.BadRequest();

            var result = await service.UpdateUserProfile(context.User, input, cancellationToken);
            return result.IsSuccess
                ? Results.Ok(result.Value)
                : Results.BadRequest(new { error = "invalid_profile" });
        });
    }

    private static async Task<bool> ValidCsrf(HttpContext context, IAntiforgery csrf)
    {
        try
        {
            await csrf.ValidateRequestAsync(context);
            return true;
        }
        catch (AntiforgeryValidationException)
        {
            return false;
        }
    }
}
