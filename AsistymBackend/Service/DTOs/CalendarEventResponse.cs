namespace AsistymBackend.Service.DTOs;

public record CalendarEventResponse(long Id, string Type, string Title, string Description, DateTime StartsAt, DateTime EndsAt);
