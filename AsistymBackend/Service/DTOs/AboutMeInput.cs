namespace AsistymBackend.Service.DTOs;

public sealed record AboutMeInput(
    string? Subheader,
    string? Description,
    int Position,
    bool IsPublic);

public sealed record AboutMeReorderInput(IReadOnlyList<int> Ids);
