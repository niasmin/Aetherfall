using UnrealBuildTool;

public class AetherfallTarget : TargetRules
{
    public AetherfallTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("Aetherfall");
    }
}
