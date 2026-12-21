using System;
using System.Collections.Generic;
using UnityEngine;

namespace BadmintonPro
{
    public static class CareerAndProgression
    {
        public static readonly CareerTournament[] Tournaments = new[]
        {
            new CareerTournament { index = 0, nameVN = "Giải CLB Hà Nội", nameEN = "Hanoi Club Open", opponentName = "Minh Anh", difficulty = AIDifficulty.Club, rewardCoins = 250, rankPoints = 120, opponentModelName = "Athlete_Male_Blue" },
            new CareerTournament { index = 1, nameVN = "Vietnam Open S100", nameEN = "Vietnam Open S100", opponentName = "Tuấn Kiệt", difficulty = AIDifficulty.Club, rewardCoins = 400, rankPoints = 220, opponentModelName = "Athlete_Female_Gold" },
            new CareerTournament { index = 2, nameVN = "Thailand Masters S300", nameEN = "Thailand Masters S300", opponentName = "Kunlavut S.", difficulty = AIDifficulty.National, rewardCoins = 650, rankPoints = 380, opponentModelName = "Athlete_Male_Blue" },
            new CareerTournament { index = 3, nameVN = "Malaysia Open S500", nameEN = "Malaysia Open S500", opponentName = "Lee Zii K.", difficulty = AIDifficulty.National, rewardCoins = 900, rankPoints = 550, opponentModelName = "Athlete_Female_Teal" },
            new CareerTournament { index = 4, nameVN = "Indonesia Open S1000", nameEN = "Indonesia Open S1000", opponentName = "Anthony G.", difficulty = AIDifficulty.WorldTop10, rewardCoins = 1400, rankPoints = 850, opponentModelName = "Athlete_Male_Blue" },
            new CareerTournament { index = 5, nameVN = "All England Open", nameEN = "All England Open", opponentName = "Viktor A.", difficulty = AIDifficulty.WorldTop10, rewardCoins = 2000, rankPoints = 1200, opponentModelName = "Athlete_Female_Gold" },
            new CareerTournament { index = 6, nameVN = "BWF World Tour Finals", nameEN = "World Tour Finals", opponentName = "Shi Yu Q.", difficulty = AIDifficulty.Legend, rewardCoins = 3000, rankPoints = 1800, opponentModelName = "Athlete_Male_Blue" },
            new CareerTournament { index = 7, nameVN = "Vô Địch Thế Giới", nameEN = "World Championship", opponentName = "Lin Dan Prime", difficulty = AIDifficulty.Legend, rewardCoins = 5000, rankPoints = 3000, opponentModelName = "Athlete_Female_Teal" },
        };

        public static int Coins
        {
            get => PlayerPrefs.GetInt("Coins", 500);
            set { PlayerPrefs.SetInt("Coins", Mathf.Max(0, value)); PlayerPrefs.Save(); }
        }

        public static int RankPoints
        {
            get => PlayerPrefs.GetInt("RankPoints", 0);
            set { PlayerPrefs.SetInt("RankPoints", Mathf.Max(0, value)); PlayerPrefs.Save(); }
        }

        public static int WorldRank => Mathf.Max(1, 150 - RankPoints / 55);

        public static int UnlockedTourIndex
        {
            get => PlayerPrefs.GetInt("UnlockedTour", 0);
            set { PlayerPrefs.SetInt("UnlockedTour", Mathf.Clamp(value, 0, Tournaments.Length - 1)); PlayerPrefs.Save(); }
        }

        public static int SelectedAthleteIndex
        {
            get => PlayerPrefs.GetInt("SelectedAthlete", 0);
            set { PlayerPrefs.SetInt("SelectedAthlete", value); PlayerPrefs.Save(); }
        }

        public static int SmashLevel
        {
            get => PlayerPrefs.GetInt("Stat_Smash", 1);
            set { PlayerPrefs.SetInt("Stat_Smash", Mathf.Clamp(value, 1, 10)); PlayerPrefs.Save(); }
        }

        public static int SpeedLevel
        {
            get => PlayerPrefs.GetInt("Stat_Speed", 1);
            set { PlayerPrefs.SetInt("Stat_Speed", Mathf.Clamp(value, 1, 10)); PlayerPrefs.Save(); }
        }

        public static int StaminaLevel
        {
            get => PlayerPrefs.GetInt("Stat_Stamina", 1);
            set { PlayerPrefs.SetInt("Stat_Stamina", Mathf.Clamp(value, 1, 10)); PlayerPrefs.Save(); }
        }

        public static int NetLevel
        {
            get => PlayerPrefs.GetInt("Stat_Net", 1);
            set { PlayerPrefs.SetInt("Stat_Net", Mathf.Clamp(value, 1, 10)); PlayerPrefs.Save(); }
        }

        public static readonly string[] RacketNames = { "Club Carbon 77", "AeroSpeed 90 Pro", "Astrox 100ZZ Tour", "Dragon Gold BWF" };
        public static readonly int[] RacketCosts = { 0, 450, 1100, 2400 };
        public static readonly string[] ShoeNames = { "Court Grip 50", "PowerCushion 65Z", "Aerus Z2 Feather", "BWF Carbon Pro X" };
        public static readonly int[] ShoeCosts = { 0, 400, 950, 2100 };

        public static int RacketTier
        {
            get => PlayerPrefs.GetInt("RacketTier", 0); // 0..3
            set { PlayerPrefs.SetInt("RacketTier", Mathf.Clamp(value, 0, 3)); PlayerPrefs.Save(); }
        }

        public static int ShoeTier
        {
            get => PlayerPrefs.GetInt("ShoeTier", 0); // 0..3
            set { PlayerPrefs.SetInt("ShoeTier", Mathf.Clamp(value, 0, 3)); PlayerPrefs.Save(); }
        }

        public static int GetUpgradeCost(int currentLevel) => 150 + currentLevel * 120;

        public static PlayerAttributes BuildPlayerAttributes()
        {
            float racketPowerBonus = RacketTier * 0.06f;
            float racketPrecisionBonus = RacketTier * 0.05f;
            float[] shoeSpeedBonuses = { 0f, 0.22f, 0.44f, 0.68f };
            float[] shoeRecBonuses = { 1.0f, 1.15f, 1.32f, 1.50f };
            int st = Mathf.Clamp(ShoeTier, 0, 3);
            return new PlayerAttributes
            {
                moveSpeed = 4.45f + (SpeedLevel - 1) * 0.15f + shoeSpeedBonuses[st],
                smashPower = 0.96f + (SmashLevel - 1) * 0.035f + racketPowerBonus,
                netPrecision = 0.95f + (NetLevel - 1) * 0.05f + racketPrecisionBonus,
                maxStamina = 100f + (StaminaLevel - 1) * 10f,
                staminaRecovery = shoeRecBonuses[st]
            };
        }
    }
}
