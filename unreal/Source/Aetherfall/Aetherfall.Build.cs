using UnrealBuildTool;

public class Aetherfall : ModuleRules
{
    public Aetherfall(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new string[] {
            "Core", "CoreUObject", "Engine", "InputCore", "HTTP", "Json",
            "ProceduralMeshComponent"
        });
    }
}
