using System.Security.Claims;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public class ProfileService
{
    public const string ProfileSetupTaskTitle = "Set up your account";

    private readonly AsistymDbContext _dbContext;

    public ProfileService(AsistymDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<ModelResult<UserProfile>> GetUserProfile(ClaimsPrincipal principal)
    {
        if (!TryGetClientId(principal, out var userId))
            return ModelResult<UserProfile>.Failure("Failed to get user");

        var user = await _dbContext.Users.FindAsync(userId);
        return user is null
            ? ModelResult<UserProfile>.Failure("Failed to get user")
            : ModelResult<UserProfile>.Success(ToProfile(user));
    }

    public async Task<ModelResult<UserProfile>> UpdateUserProfile(
        ClaimsPrincipal principal,
        ClientProfileInput input,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetClientId(principal, out var userId))
            return ModelResult<UserProfile>.Failure("Failed to get user");

        if (!TryNormalise(input, out var city, out var dateOfBirth, out var profileImageUrl))
            return ModelResult<UserProfile>.Failure("Invalid profile details");

        var user = await _dbContext.Users.SingleOrDefaultAsync(
            entry => entry.Id == userId && entry.Role == "Client",
            cancellationToken);
        if (user is null)
            return ModelResult<UserProfile>.Failure("Failed to get user");

        user.City = city;
        user.DateOfBirth = dateOfBirth;
        user.ProfileImageUrl = profileImageUrl;
        await _dbContext.SaveChangesAsync(cancellationToken);
        await EnsureProfileSetupTaskAsync(user, cancellationToken);

        return ModelResult<UserProfile>.Success(ToProfile(user));
    }

    public async Task EnsureProfileSetupTaskAsync(int userId, CancellationToken cancellationToken = default)
    {
        var user = await _dbContext.Users.SingleOrDefaultAsync(
            entry => entry.Id == userId && entry.Role == "Client",
            cancellationToken);
        if (user is not null)
            await EnsureProfileSetupTaskAsync(user, cancellationToken);
    }

    private async Task EnsureProfileSetupTaskAsync(User user, CancellationToken cancellationToken)
    {
        var setupTask = await _dbContext.ClientTasks.SingleOrDefaultAsync(
            task => task.ClientId == user.Id && task.Title == ProfileSetupTaskTitle,
            cancellationToken);

        if (IsProfileComplete(user))
        {
            if (setupTask is not null && setupTask.CompletedAt is null)
            {
                setupTask.CompletedAt = DateTime.UtcNow;
                await _dbContext.SaveChangesAsync(cancellationToken);
            }

            return;
        }

        if (setupTask is null)
        {
            _dbContext.ClientTasks.Add(new ClientTask
            {
                ClientId = user.Id,
                Title = ProfileSetupTaskTitle,
                Description = "Add your city and date of birth so your practitioner can personalise your programme. Your profile picture is optional.",
                Pillar = "Habitual",
                CreatedAt = DateTime.UtcNow
            });
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
    }

    public static bool IsProfileComplete(User user) =>
        !string.IsNullOrWhiteSpace(user.City) && user.DateOfBirth.HasValue;

    public static UserProfile ToProfile(User user)
    {
        return new UserProfile
        {
            Id = user.Id,
            FirstName = user.FirstName,
            LastName = user.LastName,
            Email = user.Email,
            PhoneNumber = user.PhoneNumber,
            City = user.City,
            DateOfBirth = user.DateOfBirth,
            ProfileImageUrl = user.ProfileImageUrl,
            IsProfileComplete = IsProfileComplete(user)
        };
    }

    private static bool TryGetClientId(ClaimsPrincipal principal, out int userId)
    {
        userId = 0;
        return principal.Identity?.IsAuthenticated == true &&
               principal.IsInRole("Client") &&
               int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out userId) &&
               userId > 0;
    }

    private static bool TryNormalise(
        ClientProfileInput input,
        out string city,
        out DateTime? dateOfBirth,
        out string profileImageUrl)
    {
        city = input.City?.Trim() ?? string.Empty;
        dateOfBirth = input.DateOfBirth?.Date;
        profileImageUrl = input.ProfileImageUrl?.Trim() ?? string.Empty;

        if (city.Length > 128 || profileImageUrl.Length > 2048)
            return false;

        if (dateOfBirth.HasValue &&
            (dateOfBirth.Value.Date > DateTime.UtcNow.Date || dateOfBirth.Value.Year < 1900))
            return false;

        if (profileImageUrl.Length > 0 &&
            (!Uri.TryCreate(profileImageUrl, UriKind.Absolute, out var uri) ||
             uri.Scheme != Uri.UriSchemeHttps ||
             !string.Equals(uri.Host, "res.cloudinary.com", StringComparison.OrdinalIgnoreCase)))
            return false;

        return true;
    }
}
