using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using AsistymBackend.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

public class DataProtectionKeysTests
{
    [Fact]
    public void Encrypted_keys_are_shared_between_instances()
    {
        using var rsa = RSA.Create(2048);
        var request = new CertificateRequest("CN=Asistym test", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
        var root = new InMemoryDatabaseRoot();
        var name = Guid.NewGuid().ToString();

        ServiceProvider CreateInstance()
        {
            var services = new ServiceCollection();
            services.AddLogging();
            services.AddDbContext<AsistymDbContext>(options => options.UseInMemoryDatabase(name, root));
            services.AddDataProtection().SetApplicationName("Asistym")
                .PersistKeysToDbContext<AsistymDbContext>().ProtectKeysWithCertificate(certificate);
            return services.BuildServiceProvider();
        }

        using var first = CreateInstance();
        var encrypted = first.GetRequiredService<IDataProtectionProvider>().CreateProtector("session").Protect("example");
        using var scope = first.CreateScope();
        var stored = scope.ServiceProvider.GetRequiredService<AsistymDbContext>().DataProtectionKeys.Single();
        Assert.Contains("encryptedSecret", stored.Xml);
        using var second = CreateInstance();
        Assert.Equal("example", second.GetRequiredService<IDataProtectionProvider>().CreateProtector("session").Unprotect(encrypted));
    }
}
