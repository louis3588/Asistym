using System;
using System.Threading.Tasks;
using AsistymBackend.Data;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.OpenApi;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using AsistymBackend.Service;
using AsistymBackend.Security;
using Microsoft.AspNetCore.Identity;
using AsistymBackend.Models;
using System.Threading.RateLimiting;
using System.Net;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using AsistymBackend.Service.Interface;
using AsistymBackend.Service.Email;

DotNetEnv.Env.NoClobber().Load();
var builder = WebApplication.CreateBuilder(args);
var keyDirectory = builder.Configuration["DataProtection:KeysPath"];
if (builder.Configuration.GetValue<bool>("DataProtection:UseDatabase"))
{
    var certificate = builder.Configuration["DataProtection:CertificateBase64"];
    var password = builder.Configuration["DataProtection:CertificatePassword"];
    if (string.IsNullOrWhiteSpace(certificate) || string.IsNullOrWhiteSpace(password))
        throw new InvalidOperationException("Database Data Protection requires an encryption certificate and password.");
    var keyCertificate = X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(certificate), password,
        X509KeyStorageFlags.EphemeralKeySet);
    if (!keyCertificate.HasPrivateKey)
        throw new InvalidOperationException("The Data Protection certificate must contain a private key.");
    builder.Services.AddDataProtection().SetApplicationName("Asistym")
        .PersistKeysToDbContext<AsistymDbContext>().ProtectKeysWithCertificate(keyCertificate);
}
else if (!string.IsNullOrWhiteSpace(keyDirectory))
{
    builder.Services.AddDataProtection()
        .SetApplicationName("Asistym")
        .PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}
else if (Path.GetFileName(Path.TrimEndingDirectorySeparator(builder.Environment.ContentRootPath)) == "AsistymBackend")
{
    // Preserve the previous default data-protection discriminator when this
    // source directory is renamed. Published /app deployments are unaffected.
    var parent = Directory.GetParent(Path.TrimEndingDirectorySeparator(builder.Environment.ContentRootPath));
    if (parent is not null)
    {
        var previousRoot = Path.Combine(parent.FullName, "CatalysticBackend") + Path.DirectorySeparatorChar;
        builder.Services.AddDataProtection().SetApplicationName(previousRoot);
    }
}

var trustedProxies = builder.Configuration.GetSection("ReverseProxy:KnownProxies").Get<string[]>() ?? [];
if (trustedProxies.Length > 0)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        foreach (var proxy in trustedProxies)
        {
            if (!IPAddress.TryParse(proxy, out var address))
                throw new InvalidOperationException("ReverseProxy:KnownProxies must contain valid IP addresses.");
            options.KnownProxies.Add(address);
        }
    });
}
var connectionString =
    $"Host={Environment.GetEnvironmentVariable("PGHOST")};" +
    $"Database={Environment.GetEnvironmentVariable("PGDATABASE")};" +
    $"Username={Environment.GetEnvironmentVariable("PGUSER")};" +
    $"Password={Environment.GetEnvironmentVariable("PGPASSWORD")};" +
    $"SSL Mode={Environment.GetEnvironmentVariable("PGSSLMODE")};" +
    $"Channel Binding={Environment.GetEnvironmentVariable("PGCHANNELBINDING")}";

builder.Services.AddDbContext<AsistymDbContext>(option =>
{
    option.UseNpgsql(connectionString);
});


builder.Services.AddScoped<SessionValidation>();
builder.Services.AddScoped<BlogService>();
builder.Services.AddScoped<AssessmentService>();
builder.Services.AddScoped<ClientNotificationService>();
builder.Services.AddScoped<CalendarService>();
builder.Services.AddScoped<AboutMeService>();
builder.Services.AddScoped<ProfileService>();
builder.Services.AddScoped<FileAccessService>();
builder.Services.AddScoped<FileQuotaService>();
builder.Services.AddScoped<IFileQuotaService>(services => services.GetRequiredService<FileQuotaService>());
builder.Services.AddScoped<FileTransferService>();
builder.Services.AddScoped<FileRecoveryService>();
builder.Services.AddScoped<DataRetentionService>();
builder.Services.AddSingleton<IUploadLeaseHeartbeat, UploadLeaseHeartbeat>();
builder.Services.AddScoped<FileReconciliationService>();
builder.Services.AddScoped<R2FileStore>();
builder.Services.AddScoped<IFileStore>(services => services.GetRequiredService<R2FileStore>());
builder.Services.AddScoped<IFileReader>(services => services.GetRequiredService<R2FileStore>());
builder.Services.AddSingleton<ILegacyWordPreview, LegacyWordPreview>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddHttpClient<IEmailSender, CloudflareEmailSender>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
});
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "__Host-Catalystic.Antiforgery";
    options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("authentication", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(5), QueueLimit = 0 }));
    options.AddPolicy("enquiries", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromMinutes(15), QueueLimit = 0 }));
});
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "__Host-Catalystic.Session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.Cookie.Path = "/";
        options.ExpireTimeSpan = TimeSpan.FromHours(8);
        options.SlidingExpiration = false;
        options.EventsType = typeof(SessionValidation);
    });
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
    options.AddPolicy("Client", policy => policy.RequireRole("Client"));
    options.AddPolicy("Admin", policy => policy.RequireRole("Admin"));
});

builder.Services.AddOpenApi("v1", options =>
{
    options.AddDocumentTransformer((document, context, cancellationToken) =>
    {
        document.Info = new OpenApiInfo
        {
            Title = "Asistym API",
            Version = "v1"
        };
        return Task.CompletedTask;
    });
});

var app = builder.Build();

if (builder.Configuration.GetValue<bool>("CloudflareContainer"))
{
    // The container is only reachable through its Worker; do not accept forwarded
    // headers supplied by the browser as evidence of HTTPS.
    app.Use(async (context, next) =>
    {
        context.Request.Scheme = "https";
        var clientIp = context.Request.Headers["X-Asistym-Client-Ip"].ToString();
        context.Connection.RemoteIpAddress = IPAddress.TryParse(clientIp, out var address) ? address : null;
        context.Request.Headers.Remove("X-Asistym-Client-Ip");
        await next();
    });
}

if (args.Length == 1 && args[0] == "bootstrap-admin")
{
    await AdminBootstrap.RunAsync(app.Services);
    return;
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.UseSwaggerUI(options =>
    {
        // Relative to /swagger/index.html, including when hosted under a path base.
        options.SwaggerEndpoint("../openapi/v1.json", "Asistym API v1");
    });
}
if (trustedProxies.Length > 0)
{
    app.UseForwardedHeaders();
}
app.UseHttpsRedirection();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapAccountEndpoints();
app.MapEnquiryEndpoints();
app.MapClientWorkEndpoints();
app.MapInvitationEndpoints();
app.MapBlogEndpoints();
app.MapAssessmentEndpoints();
app.MapNotificationEndpoints();
app.MapWeeklyReviewEndpoints();
app.MapCalendarEndpoints();
app.MapAboutMeEndpoints();
app.MapProfileEndpoints();
app.MapPost("/internal/data-retention", async (HttpContext context, DataRetentionService retention, IConfiguration configuration) =>
{
    var expected = configuration["Maintenance:Secret"] ?? configuration["MAINTENANCE_SECRET"];
    var supplied = context.Request.Headers["X-Asistym-Maintenance-Secret"].ToString();
    if (string.IsNullOrWhiteSpace(expected) || supplied.Length != expected.Length ||
        !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(supplied), Encoding.UTF8.GetBytes(expected)))
        return Results.Unauthorized();

    var result = await retention.RunScheduledCleanupAsync(context.RequestAborted);
    if (result is null) return Results.Conflict(new { error = "A maintenance run is already in progress." });
    return Results.Ok(result);
}).AllowAnonymous();
if (builder.Configuration.GetValue<bool>("R2:Enabled"))
{
    app.MapFileEndpoints();
    app.MapPost("/internal/file-recovery", async (HttpContext context, FileRecoveryService recovery, IConfiguration configuration, ILoggerFactory loggerFactory) =>
    {
        var expected = configuration["R2:RecoverySecret"];
        var supplied = context.Request.Headers["X-Asistym-Recovery-Secret"].ToString();

        if (string.IsNullOrWhiteSpace(expected) || expected.Length < 32 || supplied.Length != expected.Length ||
            !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                System.Text.Encoding.UTF8.GetBytes(expected), System.Text.Encoding.UTF8.GetBytes(supplied)))
        {
            return Results.Unauthorized();
        }

        var count = await recovery.RetryPendingDeletionsAsync(context.RequestAborted);
        if (count is null) return Results.Conflict();

        loggerFactory.CreateLogger("FileRecovery").LogInformation("Scheduled file recovery completed; {Count} files deleted.", count.Value);
        return Results.Ok(new { deleted = count.Value });
    }).AllowAnonymous();
}
app.Run();

