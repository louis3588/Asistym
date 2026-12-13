using System.Net;
using System.Net.Http.Json;
using System.IO.Compression;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Encodings.Web;
using Amazon.S3.Model;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Security;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AsistymBackend.Tests.FileManagement;

public class FileFlowTests
{
    private static readonly byte[] Pdf = "%PDF-1.4\nexample"u8.ToArray();

    [Fact]
    public async Task UploadAssignmentPreviewDownloadRevocationAndDeletionUsePrivateStorage()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        using var otherClient = fixture.Client("Client", 2);
        await fixture.AuthoriseWritesAsync(admin);

        using var upload = Upload("../private.pdf", Pdf);
        var created = await admin.PostAsync("/api/admin/files/", upload);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await created.Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        Assert.Single(fixture.Store.Objects);
        Assert.DoesNotContain("private.pdf", fixture.Store.Objects.Single().Key);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/preview")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/admin/files/{id}/clients/1", new { canDownload = false })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await otherClient.GetAsync($"/api/client/files/{id}/preview")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/download")).StatusCode);
        var preview = await client.GetAsync($"/api/client/files/{id}/preview");
        Assert.Equal(HttpStatusCode.OK, preview.StatusCode);
        Assert.Equal(Pdf, await preview.Content.ReadAsByteArrayAsync());
        Assert.Equal("application/pdf", preview.Content.Headers.ContentType!.MediaType);
        Assert.Contains("frame-ancestors 'self'", preview.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Contains("no-store", preview.Headers.CacheControl!.ToString());
        Assert.Equal("nosniff", preview.Headers.GetValues("X-Content-Type-Options").Single());

        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/admin/files/{id}/clients/1", new { canDownload = true })).StatusCode);
        var download = await client.GetAsync($"/api/client/files/{id}/download");
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal(Pdf, await download.Content.ReadAsByteArrayAsync());
        Assert.Equal("attachment", download.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/admin/files/{id}/clients/1")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/download")).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/admin/files/{id}")).StatusCode);
        Assert.Single(fixture.Store.Objects);
        await using (var scope = fixture.App.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
            Assert.Equal(StoredFileStatus.Deleting, (await db.StoredFiles.SingleAsync()).Status);
        }
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/admin/files/{id}/retry-deletion", null)).StatusCode);
        Assert.Empty(fixture.Store.Objects);
        await using var verify = fixture.App.Services.CreateAsyncScope();
        Assert.Empty(await verify.ServiceProvider.GetRequiredService<AsistymDbContext>().StoredFiles.ToListAsync());
    }

    [Fact]
    public async Task RejectsUnauthorisedAndCsrfRequestsWithoutChangingStorage()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        using var anonymous = fixture.Client(null, 0);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/admin/files/")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/client/files/")).StatusCode);
        using var upload = Upload("file.pdf", Pdf);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync("/api/admin/files/", upload)).StatusCode);
        Assert.Empty(fixture.Store.Objects);
    }

    [Fact]
    public async Task RecoveryScheduleIsVisibleOnlyToAdministrators()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        var response = await admin.GetAsync("/api/admin/files/recovery-schedule");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        Assert.True((await response.Content.ReadFromJsonAsync<ScheduleStatus>())!.Enabled);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/admin/files/recovery-schedule")).StatusCode);
    }

    [Fact]
    public async Task TaskAttachmentGrantsViewAccessAndAppearsInSharedFileList()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        await fixture.AuthoriseWritesAsync(admin);

        using var upload = Upload("guide.pdf", Pdf);
        var fileId = (await (await admin.PostAsync("/api/admin/files/", upload)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        long taskId;
        await using (var scope = fixture.App.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
            var task = new ClientTask { ClientId = 1, Title = "Read the guide", Description = "Review the shared guide", Pillar = "Physical", CreatedAt = DateTime.UtcNow };
            db.ClientTasks.Add(task);
            await db.SaveChangesAsync();
            taskId = task.Id;
        }

        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsync($"/api/admin/files/{fileId}/tasks/{taskId}", null)).StatusCode);
        var sharedFiles = await client.GetFromJsonAsync<List<ClientFileSummary>>("/api/client/files/");
        Assert.NotNull(sharedFiles);
        var shared = Assert.Single(sharedFiles!);
        Assert.False(shared.CanDownload);
        Assert.Contains("Read the guide", shared.TaskTitles);
    }

    [Fact]
    public async Task UnsupportedPreviewAndIncorrectRemoteLengthAreRejected()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        await fixture.AuthoriseWritesAsync(admin);
        using var upload = Upload("file.bin", "unsupported"u8.ToArray());
        var id = (await (await admin.PostAsync("/api/admin/files/", upload)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        await admin.PutAsJsonAsync($"/api/admin/files/{id}/clients/1", new { canDownload = true });
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await client.GetAsync($"/api/client/files/{id}/preview")).StatusCode);
        fixture.Store.IncorrectLength = true;
        Assert.Equal(HttpStatusCode.BadGateway, (await client.GetAsync($"/api/client/files/{id}/download")).StatusCode);
    }

    [Fact]
    public async Task DocxPreviewIsPrivateHtmlAndInvalidArchivesAreRejected()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        await fixture.AuthoriseWritesAsync(admin);
        using var document = new MemoryStream();
        using (var archive = new ZipArchive(document, ZipArchiveMode.Create, leaveOpen: true))
        using (var writer = new StreamWriter(archive.CreateEntry("word/document.xml").Open()))
            writer.Write("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:p><w:r><w:t>Private notes</w:t></w:r></w:p></w:document>");

        using var upload = Upload("notes.docx", document.ToArray());
        var id = (await (await admin.PostAsync("/api/admin/files/", upload)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/admin/files/{id}/clients/1", new { canDownload = false })).StatusCode);
        var preview = await client.GetAsync($"/api/client/files/{id}/preview");
        Assert.Equal(HttpStatusCode.OK, preview.StatusCode);
        Assert.Equal("text/html", preview.Content.Headers.ContentType!.MediaType);
        var previewMarkup = await preview.Content.ReadAsStringAsync();
        Assert.Contains("Private notes", previewMarkup);
        Assert.Contains("class=\"page\"", previewMarkup);
        Assert.Contains("sandbox", preview.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/download")).StatusCode);

        using var invalid = Upload("bad.docx", "not a document"u8.ToArray());
        var badId = (await (await admin.PostAsync("/api/admin/files/", invalid)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        await admin.PutAsJsonAsync($"/api/admin/files/{badId}/clients/1", new { canDownload = false });
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await client.GetAsync($"/api/client/files/{badId}/preview")).StatusCode);
    }

    [Fact]
    public async Task LegacyWordPreviewRequiresAssignmentAndUsesPrivateConverter()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        using var client = fixture.Client("Client", 1);
        await fixture.AuthoriseWritesAsync(admin);
        using var upload = Upload("notes.doc", new byte[] { 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1 });
        var id = (await (await admin.PostAsync("/api/admin/files/", upload)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/preview")).StatusCode);
        Assert.Equal(0, fixture.Converter.Calls);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/admin/files/{id}/clients/1", new { canDownload = false })).StatusCode);
        var preview = await client.GetAsync($"/api/client/files/{id}/preview");
        Assert.Equal(HttpStatusCode.OK, preview.StatusCode);
        var previewMarkup = await preview.Content.ReadAsStringAsync();
        Assert.Contains("Private document", previewMarkup);
        Assert.Contains("class=\"page\"", previewMarkup);
        Assert.Equal("text/html", preview.Content.Headers.ContentType!.MediaType);
        Assert.Equal(1, fixture.Converter.Calls);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/client/files/{id}/download")).StatusCode);
        fixture.Converter.Unavailable = true;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.GetAsync($"/api/client/files/{id}/preview")).StatusCode);
    }

    [Fact]
    public async Task FailedDeletePreservesFileAndQuotaUntilRetrySucceeds()
    {
        await using var fixture = await Fixture.CreateAsync();
        using var admin = fixture.Client("Admin", 99);
        await fixture.AuthoriseWritesAsync(admin);
        using var upload = Upload("file.pdf", Pdf);
        var id = (await (await admin.PostAsync("/api/admin/files/", upload)).Content.ReadFromJsonAsync<CreatedFile>())!.Id;
        await admin.DeleteAsync($"/api/admin/files/{id}");
        fixture.Store.FailDelete = true;
        await using (var scope = fixture.App.Services.CreateAsyncScope())
        {
            var recovery = scope.ServiceProvider.GetRequiredService<FileRecoveryService>();
            await Assert.ThrowsAsync<IOException>(() => recovery.RetryDeletionAsync(id, default));
            var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
            Assert.Equal(StoredFileStatus.Deleting, (await db.StoredFiles.SingleAsync()).Status);
            Assert.Equal(Pdf.Length, await new FileQuotaService(db, TimeProvider.System, fixture.Store).AccountedBytesAsync(default));
        }
        Assert.Single(fixture.Store.Objects);
        fixture.Store.FailDelete = false;
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PostAsync($"/api/admin/files/{id}/retry-deletion", null)).StatusCode);
        Assert.Empty(fixture.Store.Objects);
    }

    [Fact]
    public async Task QuotaBoundaryRejectsUploadBeforeWritingAndRetainsDeletingReservations()
    {
        await using var fixture = await Fixture.CreateAsync();
        await using (var scope = fixture.App.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
            db.StoredFiles.Add(new StoredFile { ObjectKey = "files/reserved", DisplayName = "Reserved",
                ContentType = "application/octet-stream", SizeBytes = FileQuotaService.LimitBytes - 3,
                Status = StoredFileStatus.Deleting });
            await db.SaveChangesAsync();
        }
        using var admin = fixture.Client("Admin", 99);
        await fixture.AuthoriseWritesAsync(admin);
        using var tooLarge = Upload("large.bin", new byte[4]);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsync("/api/admin/files/", tooLarge)).StatusCode);
        Assert.Empty(fixture.Store.Objects);
        using var exactFit = Upload("fits.bin", new byte[3]);
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsync("/api/admin/files/", exactFit)).StatusCode);
        Assert.Single(fixture.Store.Objects);
    }

    [Fact]
    public async Task AmbiguousUploadFailurePreservesReservationAndRemoteObject()
    {
        await using var fixture = await Fixture.CreateAsync();
        fixture.Store.FailAfterUpload = true;
        using var admin = fixture.Client("Admin", 99);
        await fixture.AuthoriseWritesAsync(admin);
        using var upload = Upload("file.pdf", Pdf);
        await Assert.ThrowsAsync<IOException>(() => admin.PostAsync("/api/admin/files/", upload));
        Assert.Single(fixture.Store.Objects);
        await using var scope = fixture.App.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
        var file = await db.StoredFiles.SingleAsync();
        Assert.Equal(StoredFileStatus.Pending, file.Status);
        Assert.False(file.UploadWriteConfirmed);
        Assert.Equal(Pdf.Length, await new FileQuotaService(db, TimeProvider.System, fixture.Store).AccountedBytesAsync(default));
    }

    private static MultipartFormDataContent Upload(string name, byte[] data)
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent("Wellness guide"), "displayName");
        form.Add(new ByteArrayContent(data), "file", name);
        return form;
    }

    private sealed record CreatedFile(int Id);
    private sealed record ClientFileSummary(int Id, string DisplayName, string? OriginalFileName, long SizeBytes, string ContentType, DateTime CreatedAt, bool CanDownload, List<string> TaskTitles);
    private sealed record ScheduleStatus(bool Enabled);

    private sealed class Fixture(WebApplication app, MemoryStore store, FakeLegacyWordPreview converter) : IAsyncDisposable
    {
        public WebApplication App { get; } = app;
        public MemoryStore Store { get; } = store;
        public FakeLegacyWordPreview Converter { get; } = converter;

        public static async Task<Fixture> CreateAsync()
        {
            var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Testing" });
            builder.Configuration["R2:RecoveryScheduled"] = "true";
            builder.WebHost.UseTestServer();
            builder.Logging.ClearProviders().AddConsole();
            var databaseName = Guid.NewGuid().ToString();
            builder.Services.AddDbContext<AsistymDbContext>(options => options.UseInMemoryDatabase(databaseName));
            var store = new MemoryStore();
            var converter = new FakeLegacyWordPreview();
            builder.Services.AddSingleton(store);
            builder.Services.AddSingleton<IFileStore>(store);
            builder.Services.AddSingleton<IFileReader>(store);
            builder.Services.AddSingleton<ILegacyWordPreview>(converter);
            builder.Services.AddScoped<IFileQuotaService, FakeQuota>();
            builder.Services.AddScoped<FileTransferService>();
            builder.Services.AddScoped<FileAccessService>();
            builder.Services.AddScoped<FileRecoveryService>();
            builder.Services.AddScoped<FileReconciliationService>();
            builder.Services.AddDataProtection().UseEphemeralDataProtectionProvider();
            builder.Services.AddAntiforgery(options => options.HeaderName = "X-CSRF-TOKEN");
            builder.Services.AddAuthentication("test").AddScheme<AuthenticationSchemeOptions, TestAuthentication>("test", _ => { });
            builder.Services.AddAuthorization(options =>
            {
                options.AddPolicy("Admin", policy => policy.RequireRole("Admin"));
                options.AddPolicy("Client", policy => policy.RequireRole("Client"));
            });
            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapGet("/test/csrf", (HttpContext context, IAntiforgery antiforgery) => antiforgery.GetAndStoreTokens(context).RequestToken);
            app.MapFileEndpoints();
            await app.StartAsync();
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AsistymDbContext>();
            db.Users.AddRange(new User { Id = 1, Role = "Client" }, new User { Id = 2, Role = "Client" });
            await db.SaveChangesAsync();
            return new Fixture(app, store, converter);
        }

        public HttpClient Client(string? role, int id)
        {
            var client = App.GetTestClient();
            if (role is not null)
            {
                client.DefaultRequestHeaders.Add("X-Test-Role", role);
                client.DefaultRequestHeaders.Add("X-Test-Id", id.ToString());
            }
            return client;
        }

        public async Task AuthoriseWritesAsync(HttpClient client)
        {
            var response = await client.GetAsync("/test/csrf");
            client.DefaultRequestHeaders.Add("Cookie", response.Headers.GetValues("Set-Cookie").Single().Split(';')[0]);
            client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", await response.Content.ReadAsStringAsync());
        }

        public async ValueTask DisposeAsync() => await App.DisposeAsync();
    }

    private sealed class FakeLegacyWordPreview : ILegacyWordPreview
    {
        public int Calls { get; private set; }
        public bool Unavailable { get; set; }
        public Task<string> ExtractAsync(Stream document, CancellationToken cancellationToken)
        {
            Calls++;
            if (Unavailable) throw new HttpRequestException("Converter unavailable");
            return Task.FromResult("Private document");
        }
    }

    private sealed class TestAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var role = Request.Headers["X-Test-Role"].ToString();
            if (string.IsNullOrEmpty(role)) return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.Role, role), new Claim(ClaimTypes.NameIdentifier, Request.Headers["X-Test-Id"].ToString())], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }

    private sealed class FakeQuota(AsistymDbContext db, IFileStore store) : IFileQuotaService
    {
        public async Task<StoredFile?> ReserveAsync(string name, string contentType, long size, CancellationToken cancellationToken)
        {
            var used = await new FileQuotaService(db, TimeProvider.System, store).AccountedBytesAsync(cancellationToken);
            if (!FileQuotaService.CanReserve(used, size)) return null;

            var file = new StoredFile { ObjectKey = $"files/{Guid.NewGuid():N}", DisplayName = name, ContentType = contentType,
                SizeBytes = size, Status = StoredFileStatus.Pending, UploadLeaseId = Guid.NewGuid(), UploadLeaseExpiresAt = DateTime.UtcNow.AddMinutes(30) };
            db.StoredFiles.Add(file);
            await db.SaveChangesAsync(cancellationToken);
            return file;
        }
    }

    private sealed class MemoryStore : IFileStore, IFileReader
    {
        public Dictionary<string, byte[]> Objects { get; } = new();
        public bool IncorrectLength { get; set; }
        public bool FailDelete { get; set; }
        public bool FailAfterUpload { get; set; }
        public async Task UploadAsync(string key, Stream contents, string contentType, CancellationToken cancellationToken)
        {
            using var buffer = new MemoryStream();
            await contents.CopyToAsync(buffer, cancellationToken);
            Objects[key] = buffer.ToArray();
            if (FailAfterUpload) throw new IOException("Simulated lost upload response");
        }
        public Task DeleteAsync(string key, CancellationToken cancellationToken)
        {
            if (FailDelete) throw new IOException("Simulated storage failure");
            Objects.Remove(key);
            return Task.CompletedTask;
        }
        public Task<long?> GetSizeAsync(string key, CancellationToken cancellationToken) => Task.FromResult(Objects.TryGetValue(key, out var bytes) ? (long?)bytes.Length : null);
        public Task<string?> CalculateSha256Async(string key, long expectedSize, CancellationToken cancellationToken) => Task.FromResult(Objects.TryGetValue(key, out var bytes) ? Convert.ToHexStringLower(SHA256.HashData(bytes)) : null);
        public Task<ListObjectsV2Response> ListAsync(string? token, CancellationToken cancellationToken) => Task.FromResult(new ListObjectsV2Response { S3Objects = Objects.Select(item => new S3Object { Key = item.Key, Size = item.Value.Length }).ToList() });
        public Task<GetObjectResponse> OpenAsync(string key, CancellationToken cancellationToken)
        {
            var bytes = Objects[key];
            var response = new GetObjectResponse { ResponseStream = new MemoryStream(bytes) };
            response.ContentLength = bytes.Length + (IncorrectLength ? 1 : 0);
            return Task.FromResult(response);
        }
    }
}
