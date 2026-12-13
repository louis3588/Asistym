using System;

namespace AsistymBackend.Service.DTOs;

public class UserProfile
{
    public int Id { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string? LastName { get; set; }

    public string Email { get; set; }= string.Empty;
    public string PhoneNumber { get; set; }= string.Empty;
    public string City { get; set; }= string.Empty;
    public DateTime? DateOfBirth { get; set; }
    public string ProfileImageUrl { get; set; }= string.Empty;
    public bool IsProfileComplete { get; set; }
}
