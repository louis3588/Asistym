namespace AsistymBackend.Service.DTOs;

public sealed record AboutMeInput(
    string? Title,
    string? Description,
    string? ImageUrl,
    bool IsPinned);
