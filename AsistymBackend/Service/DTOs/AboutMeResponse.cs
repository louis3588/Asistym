namespace AsistymBackend.Service.DTOs;

public sealed record AboutMeResponse(
    int Id,
    string? Title,
    string Description,
    string? ImageUrl,
    bool IsPinned,
    DateTime CreatedAt);
