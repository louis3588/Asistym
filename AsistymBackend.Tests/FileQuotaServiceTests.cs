using AsistymBackend.Service;
using Xunit;

namespace AsistymBackend.Tests;

public class FileQuotaServiceTests
{
    [Fact]
    public void ReservationsRespectTheExactQuotaWithoutOverflow()
    {
        Assert.True(FileQuotaService.CanReserve(0, FileQuotaService.LimitBytes));
        Assert.True(FileQuotaService.CanReserve(FileQuotaService.LimitBytes - 1, 1));
        Assert.False(FileQuotaService.CanReserve(FileQuotaService.LimitBytes, 1));
        Assert.False(FileQuotaService.CanReserve(1, FileQuotaService.LimitBytes));
        Assert.False(FileQuotaService.CanReserve(-1, 1));
        Assert.False(FileQuotaService.CanReserve(0, 0));
        Assert.False(FileQuotaService.CanReserve(long.MaxValue, long.MaxValue));
    }
}
