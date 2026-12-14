#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "AFModel.generated.h"

class UProceduralMeshComponent;
struct FAFTrack
{
    UProceduralMeshComponent* Mesh = nullptr;
    TArray<FTransform> Poses;
};

UCLASS()
class AAFModel : public AActor
{
    GENERATED_BODY()
public:
    AAFModel();
    bool LoadModel(const FString& Asset);
    void Animate(float Dt);
    FVector Goal=FVector::ZeroVector;
    float Facing=0, Swing=0, Health=1, Phase=0, Height=185;
    bool Enemy=false;
    FString Label;
    FString AssetName;
private:
    TArray<FAFTrack> Tracks;
};
