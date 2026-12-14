#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/PlayerController.h"
#include "AFGame.generated.h"

class AAFModel;
class ACameraActor;
class FJsonObject;
class FJsonValue;

UCLASS()
class AAFGameMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AAFGameMode();
};

UCLASS()
class AAFController : public APlayerController
{
    GENERATED_BODY()
    friend class AAFHud;
public:
    AAFController();
    virtual void BeginPlay() override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
    virtual void PlayerTick(float Dt) override;
private:
    UPROPERTY() TObjectPtr<ACameraActor> Camera;
    UPROPERTY() TObjectPtr<AAFModel> Terrain;
    UPROPERTY() TMap<FString,TObjectPtr<AAFModel>> Units;

    FString Server,Session,Guest,HeroId,Status,FocusId,HuntStatus;
    int32 Job=-1,Region=-1,Level=1,Online=0,Gold=0,Potions=0;
    float HP=0,MP=0,XP=0,AttackTimer=0,PollTimer=0,MoveTimer=0,HuntPing=0;
    float Orbit=0,Pitch=-13,Zoom=560;
    bool InFlight=false,WasMoving=false,Ready=false,Dead=false;
    FVector2D LastMove=FVector2D::ZeroVector;
    TArray<TSharedPtr<FJsonValue>> Outbox;
    TArray<float> Cooldowns;
    void Poll();
    void Receive(const TSharedPtr<FJsonObject>& Message);
    void ApplyState(const TSharedPtr<FJsonObject>& State);
    void HandleInput(float Dt);
    TSharedPtr<FJsonObject> Order(const FString& Type);
    void Disconnect();
    AAFModel* SpawnModel(const FString& Asset);
};

UCLASS()
class AAFHud : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};
