namespace AsistymBackend.Service.DTOs;

public sealed record AboutMeResponse(
    int Id,
    string Subheader,
    string? Description,
    int Position,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    bool IsPublic);
