using UnrealBuildTool;

public class AetherfallEditorTarget : TargetRules
{
    public AetherfallEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("Aetherfall");
    }
}
