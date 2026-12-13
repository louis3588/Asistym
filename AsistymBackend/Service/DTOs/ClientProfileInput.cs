namespace AsistymBackend.Service.DTOs;

public sealed record ClientProfileInput(
    string? City,
    DateTime? DateOfBirth,
    string? ProfileImageUrl);
