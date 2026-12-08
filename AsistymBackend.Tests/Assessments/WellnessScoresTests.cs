using AsistymBackend.Domain;
using Xunit;

namespace AsistymBackend.Tests;

public class WellnessScoresTests
{
    [Fact]
    public void Computes_total_and_mean_from_seven_pillars_and_preos()
    {
        var scores = new WellnessScores(6, 5, 4, 7, 8, 3, 5, 6);

        Assert.Equal(44m, scores.Total);
        Assert.Equal(5.5m, scores.Mean);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(11)]
    public void Rejects_out_of_range_scores(int value)
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new WellnessScores(value, 5, 5, 5, 5, 5, 5, 5));
        Assert.Throws<ArgumentOutOfRangeException>(() => new WellnessScores(5, 5, 5, 5, 5, 5, 5, value));
    }

    [Fact]
    public void Accepts_range_boundaries_and_fractional_scores()
    {
        var scores = new WellnessScores(0, 10, 5.5m, 5, 5, 5, 5, 5);

        Assert.Equal(40.5m, scores.Total);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    [InlineData(7)]
    public void RejectsInvalidScoresInEveryPosition(int position)
    {
        foreach (var invalid in new[] { -0.01m, 10.01m })
        {
            var values = Enumerable.Repeat(5m, 8).ToArray();
            values[position] = invalid;

            Assert.Throws<ArgumentOutOfRangeException>(() => new WellnessScores(
                values[0], values[1], values[2], values[3],
                values[4], values[5], values[6], values[7]));
        }
    }

    [Fact]
    public void MaximumScoresProduceMaximumTotalAndMean()
    {
        var scores = new WellnessScores(10, 10, 10, 10, 10, 10, 10, 10);

        Assert.Equal(80m, scores.Total);
        Assert.Equal(10m, scores.Mean);
    }
}
