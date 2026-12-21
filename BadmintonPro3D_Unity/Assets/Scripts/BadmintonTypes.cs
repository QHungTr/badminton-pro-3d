using System;
using UnityEngine;

namespace BadmintonPro
{
    public enum ShotType
    {
        Clear,
        Drop,
        Smash,
        Drive,
        Lift,
        NetShot,
        ServeShort,
        ServeHigh
    }

    public enum GameMode
    {
        QuickMatchSingles,
        QuickMatchDoubles,
        CareerMatch,
        TrainingDrill,
        KnockoutTournament
    }

    public enum AIDifficulty
    {
        Club = 0,
        National = 1,
        WorldTop10 = 2,
        Legend = 3
    }

    public enum TrainingType
    {
        SmashTarget,
        NetPrecision,
        DefenseSurvival,
        BackhandMastery
    }

    public static class CourtConstants
    {
        public const float HalfWidthSingles = 2.59f;
        public const float HalfWidthDoubles = 3.05f;
        public const float HalfLength = 6.70f;
        public const float ShortServiceZ = 1.98f;
        public const float DoublesLongServiceZ = 5.94f;
        public const float NetCenterHeight = 1.524f;
        public const float NetPostHeight = 1.55f;

        public static float GetNetHeightAtX(float x)
        {
            float t = Mathf.Clamp01(Mathf.Abs(x) / HalfWidthDoubles);
            return Mathf.Lerp(NetCenterHeight, NetPostHeight, t * t);
        }

        public static bool IsInBounds(Vector3 pos, bool isDoubles, float tolerance = 0.025f)
        {
            float hw = (isDoubles ? HalfWidthDoubles : HalfWidthSingles) + tolerance;
            return Mathf.Abs(pos.x) <= hw && Mathf.Abs(pos.z) <= (HalfLength + tolerance);
        }

        public static bool IsValidServiceLanding(Vector3 pos, int servingSide, bool rightServiceBox, bool isDoubles)
        {
            // Target must be on opposite side of net (sign = -servingSide)
            if (Mathf.Sign(pos.z) == servingSide) return false;
            float absZ = Mathf.Abs(pos.z);
            float maxZ = isDoubles ? DoublesLongServiceZ : HalfLength;
            float maxX = isDoubles ? HalfWidthDoubles : HalfWidthSingles;
            if (absZ < ShortServiceZ - 0.02f || absZ > maxZ + 0.02f) return false;
            if (Mathf.Abs(pos.x) > maxX + 0.02f) return false;

            // Diagonal service box check:
            // From server looking toward net, Right Box is (+X for side -1, -X for side +1).
            // Receiver's diagonal box has opposite X sign to server's box.
            bool targetPositiveX = (servingSide < 0) ? !rightServiceBox : rightServiceBox;
            if (targetPositiveX && pos.x < -0.04f) return false;
            if (!targetPositiveX && pos.x > 0.04f) return false;
            return true;
        }
    }

    [Serializable]
    public struct PlayerAttributes
    {
        public float moveSpeed;
        public float smashPower;
        public float netPrecision;
        public float maxStamina;
        public float staminaRecovery;

        public static PlayerAttributes Default => new PlayerAttributes
        {
            moveSpeed = 5.8f,
            smashPower = 1.0f,
            netPrecision = 1.0f,
            maxStamina = 100f,
            staminaRecovery = 1.0f
        };
    }

    [Serializable]
    public struct CareerTournament
    {
        public int index;
        public string nameVN;
        public string nameEN;
        public string opponentName;
        public AIDifficulty difficulty;
        public int rewardCoins;
        public int rankPoints;
        public string opponentModelName;
    }
}
