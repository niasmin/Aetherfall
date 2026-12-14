#include "AFGame.h"
#include "AFModel.h"
#include "RealmData.h"
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyLightComponent.h"
#include "Engine/Canvas.h"
#include "Engine/DirectionalLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/SkyLight.h"
#include "Engine/World.h"
#include "Components/SkyAtmosphereComponent.h"
#include "GameFramework/SpectatorPawn.h"
#include "HttpModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/SecureHash.h"
#include "HAL/FileManager.h"

namespace
{
using FObj=TSharedPtr<FJsonObject>;
using FValues=TArray<TSharedPtr<FJsonValue>>;
FString TextOf(const FObj& Object,const TCHAR* Field)
{
    FString Value;
    if(Object)Object->TryGetStringField(Field,Value);
    return Value;
}
double Num(const FObj& Object,const TCHAR* Field,double Default=0)
{
    double Value=Default;
    if(Object)Object->TryGetNumberField(Field,Value);
    return Value;
}
const FValues& ArrayOf(const FObj& Object,const TCHAR* Field)
{
    static const FValues Empty;
    const FValues* List=nullptr;
    return Object&&Object->TryGetArrayField(Field,List)?*List:Empty;
}
FVector MapPoint(double X,double Y,int Zone)
{
    const double East=(X-1050)*.035,South=(Y-700)*.035;
    return FVector(-South*100,East*100,AFData::Ground(East,South,Zone)*100+2);
}
FHttpRequestRef Post(const FString& URL,const FObj& Payload)
{
    FString Body;
    const auto Writer=TJsonWriterFactory<>::Create(&Body);
    FJsonSerializer::Serialize(Payload.ToSharedRef(),Writer);
    auto Request=FHttpModule::Get().CreateRequest();
    Request->SetURL(URL);
    Request->SetVerb(TEXT("POST"));
    Request->SetHeader(TEXT("Content-Type"),TEXT("application/json"));
    Request->SetContentAsString(Body);
    Request->SetTimeout(8.f);
    return Request;
}
const TCHAR* ClassNameFor(int32 Index)
{
    return Index==0?TEXT("Vanguard"):Index==1?TEXT("Ranger"):TEXT("Arcanist");
}
}
AAFGameMode::AAFGameMode()
{
    PlayerControllerClass=AAFController::StaticClass();
    DefaultPawnClass=ASpectatorPawn::StaticClass();
    HUDClass=AAFHud::StaticClass();
}
AAFController::AAFController()
{
    bAutoManageActiveCameraTarget=false;
}

void AAFController::BeginPlay()
{
    Super::BeginPlay();
    if(!IsLocalController())return;
    SetInputMode(FInputModeGameOnly());
    bShowMouseCursor=false;
    if(GetPawn())GetPawn()->DisableInput(this);
    Camera=GetWorld()->SpawnActor<ACameraActor>();
    Camera->GetCameraComponent()->FieldOfView=73;
    Camera->GetCameraComponent()->bConstrainAspectRatio=false;
    Camera->SetActorLocationAndRotation(FVector(-580,0,260),FRotator(-13,0,0));
    SetViewTarget(Camera);
    // All geometry and lighting are spawned at runtime on the stock Entry map.
    auto* Sun=GetWorld()->SpawnActor<ADirectionalLight>();
    auto* Key=CastChecked<UDirectionalLightComponent>(Sun->GetLightComponent());
    Key->SetMobility(EComponentMobility::Movable);
    Sun->SetActorRotation(FRotator(-31,153,0));
    Key->SetIntensity(6.5f);
    Key->SetLightColor(FLinearColor(1.f,.79f,.57f));
    Key->SetAtmosphereSunLight(true);
    AActor* Sky=GetWorld()->SpawnActor<AActor>();
    auto* Atmosphere=NewObject<USkyAtmosphereComponent>(Sky);
    Sky->SetRootComponent(Atmosphere);
    Atmosphere->RegisterComponent();
    auto* Fog=GetWorld()->SpawnActor<AExponentialHeightFog>()->FindComponentByClass<UExponentialHeightFogComponent>();
    Fog->SetMobility(EComponentMobility::Movable);
    Fog->SetFogDensity(.013f);
    Fog->SetVolumetricFog(true);
    auto* Fill=GetWorld()->SpawnActor<ASkyLight>()->FindComponentByClass<USkyLightComponent>();
    Fill->SetMobility(EComponentMobility::Movable);
    Fill->SetIntensity(1.3f);
    Fill->RecaptureSky();
    Terrain=SpawnModel(TEXT("zone0"));
    Region=0;
    Server=TEXT("http://127.0.0.1:3000");
    FParse::Value(FCommandLine::Get(),TEXT("AFServer="),Server);
    Server.RemoveFromEnd(TEXT("/"));
    const FString Path=FPaths::ProjectSavedDir()/TEXT("AFGuest")/(FMD5::HashAnsiString(*Server)+TEXT(".txt"));
    IFileManager::Get().MakeDirectory(*FPaths::GetPath(Path),true);
    if(!FFileHelper::LoadFileToString(Guest,*Path)||Guest.Len()!=32)
    {
        Guest=FGuid::NewGuid().ToString(EGuidFormats::Digits);
        if(!FFileHelper::SaveStringToFile(Guest,*Path))UE_LOG(LogTemp,Warning,TEXT("Unable to save local guest profile"));
    }
    if(Terrain)Status=TEXT("Choose your class");
}
AAFModel* AAFController::SpawnModel(const FString& Asset)
{
    AAFModel* Model=GetWorld()->SpawnActor<AAFModel>();
    if(Model && Model->LoadModel(Asset))return Model;
    if(Model)Model->Destroy();
    Status=FString::Printf(TEXT("Missing geometry: %s.afm"),*Asset);
    return nullptr;
}
void AAFController::Disconnect()
{
    if(!Session.IsEmpty())
    {
        FObj Body=MakeShared<FJsonObject>();
        Body->SetStringField(TEXT("key"),Session);
        Body->SetArrayField(TEXT("messages"),FValues());
        Body->SetBoolField(TEXT("close"),true);
        Post(Server+TEXT("/poll"),Body)->ProcessRequest();
    }
    Session.Empty(); Outbox.Reset(); Ready=false; HuntStatus.Empty(); HuntPing=0;
}
void AAFController::EndPlay(const EEndPlayReason::Type Reason)
{
    Disconnect();
    Super::EndPlay(Reason);
}
FObj AAFController::Order(const FString& Type)
{
    FObj Obj=MakeShared<FJsonObject>();
    Obj->SetStringField(TEXT("type"),Type);
    if(Outbox.Num()<64)Outbox.Add(MakeShared<FJsonValueObject>(Obj));
    return Obj;
}
void AAFController::Poll()
{
    if(InFlight||Job<0)return;
    const bool Opening=Session.IsEmpty();
    FObj Body=MakeShared<FJsonObject>();
    if(!Opening)
    {
        Body->SetStringField(TEXT("key"),Session);
        Body->SetArrayField(TEXT("messages"),Outbox);
        Outbox.Reset();
    }
    auto Request=Post(Server+(Opening?TEXT("/connect"):TEXT("/poll")),Body);
    InFlight=true;
    Request->OnProcessRequestComplete().BindWeakLambda(this,[this,Opening](FHttpRequestPtr,FHttpResponsePtr Response,bool Ok)
    {
        InFlight=false;
        if(Ok && Response && Response->GetResponseCode()==200)
        {
            const auto Reader=TJsonReaderFactory<>::Create(Response->GetContentAsString());
            if(Opening)
            {
                FObj Answer;
                if(FJsonSerializer::Deserialize(Reader,Answer))
                {
                    Session=TextOf(Answer,TEXT("key"));
                    if(!Session.IsEmpty())return;
                }
            }
            else
            {
                FValues Messages;
                if(FJsonSerializer::Deserialize(Reader,Messages))
                {
                    for(const auto& Item:Messages)if(Item && Item->Type==EJson::Object)Receive(Item->AsObject());
                    return;
                }
            }
        }
        Disconnect();
        Status=TEXT("Connection lost - retrying");
        PollTimer=2.f;
    });
    if(!Request->ProcessRequest())
    {
        InFlight=false; Disconnect(); PollTimer=2.f;
        Status=TEXT("Unable to start request - retrying");
    }
}
void AAFController::Receive(const FObj& Message)
{
    const FString Type=TextOf(Message,TEXT("type"));
    if(Type==TEXT("hello"))
    {
        auto Join=Order(TEXT("join"));
        Join->SetStringField(TEXT("token"),Guest);
        Join->SetNumberField(TEXT("cls"),Job);
        Join->SetStringField(TEXT("name"),FString(ClassNameFor(Job))+TEXT("-")+FGuid::NewGuid().ToString(EGuidFormats::Digits).Left(4));
    }
    else if(Type==TEXT("welcome"))HeroId=TextOf(Message,TEXT("id"));
    else if(Type==TEXT("state"))ApplyState(Message);
    else if(Type==TEXT("error"))
    {
        Status=TEXT("Join failed. Choose another class or check server.");
        Job=-1; Disconnect();
    }
}
void AAFController::ApplyState(const FObj& State)
{
    const FObj* Field=nullptr;
    if(!State->TryGetObjectField(TEXT("me"),Field)||!Field||!Field->IsValid())return;
    const auto& Me=*Field;
    const int32 Zone=FMath::Clamp(static_cast<int32>(Num(Me,TEXT("zone"))),0,11);
    if(Zone!=Region)
    {
        if(Terrain)Terrain->Destroy();
        Terrain=SpawnModel(FString::Printf(TEXT("zone%d"),Zone));
        Region=Zone;
    }
    HP=Num(Me,TEXT("hp"))/FMath::Max(1.,Num(Me,TEXT("maxHp")));
    MP=Num(Me,TEXT("mp"))/FMath::Max(1.,Num(Me,TEXT("maxMp")));
    XP=Num(Me,TEXT("xp"))/FMath::Max(1.,Num(Me,TEXT("next")));
    Level=Num(Me,TEXT("lv")); Gold=Num(Me,TEXT("gold"));
    Potions=Num(Me,TEXT("potions")); Online=Num(State,TEXT("online"));
    Dead=Num(Me,TEXT("dead"))>0;
    HuntStatus=TextOf(Me,TEXT("autoPlay"));
    if(!HuntStatus.IsEmpty())FocusId=TextOf(Me,TEXT("autoTarget"));
    Cooldowns.Reset();
    for(const auto& CD:ArrayOf(Me,TEXT("cd")))Cooldowns.Add(CD->AsNumber());
    TSet<FString> Seen;
    for(const bool Enemy:{false,true})
    {
        for(const auto& Value:ArrayOf(State,Enemy?TEXT("enemies"):TEXT("players")))
        {
            const FObj Data=Value->AsObject();
            const FString Id=TextOf(Data,TEXT("id"));
            if(Id.IsEmpty())continue;
            const int32 Kind=FMath::Clamp(static_cast<int32>(Num(Data,Enemy?TEXT("kind"):TEXT("cls"))),0,Enemy?29:2);
            const FString Asset=FString::Printf(TEXT("%s%d"),Enemy?TEXT("enemy"):TEXT("hero"),Kind);
            const FVector TargetPoint=MapPoint(Num(Data,TEXT("x")),Num(Data,TEXT("y")),Region);
            AAFModel* Unit=Units.FindRef(Id).Get();
            if(Unit && Unit->AssetName!=Asset){Unit->Destroy();Units.Remove(Id);Unit=nullptr;}
            if(!Unit)
            {
                Unit=SpawnModel(Asset);
                if(!Unit)continue;
                Units.Add(Id,Unit); Unit->SetActorLocation(TargetPoint);
                Unit->Enemy=Enemy;
                Unit->Label=Enemy?FString::Printf(TEXT("Lv %d"),static_cast<int32>(Num(Data,TEXT("lv")))):TextOf(Data,TEXT("name"));
                Unit->Height=Enemy?(Kind%3==2||Kind==27?345:160):220;
                Unit->Facing=Enemy?(-TargetPoint).Rotation().Yaw:0;
            }
            Unit->Goal=TargetPoint;
            Unit->Health=Num(Data,TEXT("hp"))/FMath::Max(1.,Num(Data,TEXT("maxHp")));
            Seen.Add(Id);
        }
    }
    for(auto It=Units.CreateIterator();It;++It)if(!Seen.Contains(It.Key()))
    {
        It.Value()->Destroy();It.RemoveCurrent();
    }
    for(const auto& Event:ArrayOf(State,TEXT("events")))
    {
        const auto Data=Event->AsObject();
        if(TextOf(Data,TEXT("type"))!=TEXT("cast"))continue;
        AAFModel* Unit=Units.FindRef(TextOf(Data,TEXT("id"))).Get();
        if(!Unit)continue;
        Unit->Swing=.51f;
        const FVector Aim=MapPoint(Num(Data,TEXT("tx")),Num(Data,TEXT("ty")),Region);
        if(!Aim.Equals(Unit->Goal,1))Unit->Facing=(Aim-Unit->Goal).Rotation().Yaw;
    }
    Ready=Units.Contains(HeroId)&&Terrain!=nullptr;
    if(Ready)Status.Empty();
}
void AAFController::HandleInput(float Dt)
{
    float DX=0,DY=0;
    GetInputMouseDelta(DX,DY);
    Orbit=FRotator::NormalizeAxis(Orbit+DX*.21f);
    Pitch=FMath::Clamp(Pitch+DY*.17f,-66.f,-4.f);
    if(WasInputKeyJustPressed(EKeys::MouseScrollUp))Zoom=FMath::Max(265.f,Zoom-55);
    if(WasInputKeyJustPressed(EKeys::MouseScrollDown))Zoom=FMath::Min(1050.f,Zoom+55);
    if(Dead)
    {
        if(WasInputKeyJustPressed(EKeys::Enter))Order(TEXT("revive"));
        return;
    }
    const int32 Forward=IsInputKeyDown(EKeys::W)-IsInputKeyDown(EKeys::S);
    const int32 Right=IsInputKeyDown(EKeys::D)-IsInputKeyDown(EKeys::A);
    const FVector Dir=FRotator(0,Orbit,0).RotateVector(FVector(Forward,Right,0));
    const FVector2D Move(Dir.Y,-Dir.X);
    const bool Moving=!Move.IsNearlyZero();
    MoveTimer-=Dt;
    if((Moving&&(MoveTimer<=0||!Move.Equals(LastMove,.02)))||(!Moving&&WasMoving))
    {
        auto Msg=Order(TEXT("move"));
        Msg->SetNumberField(TEXT("dx"),Move.X);Msg->SetNumberField(TEXT("dy"),Move.Y);
        MoveTimer=.23f;LastMove=Move;
    }
    WasMoving=Moving;
    if(WasInputKeyJustPressed(EKeys::G) && !Moving && Region<9)
        Order(TEXT("autoPlay"));
    if(!HuntStatus.IsEmpty())
    {
        if(WasInputKeyJustPressed(EKeys::Tab))
            Order(TEXT("autoPlay"))->SetBoolField(TEXT("stop"),true);
        HuntPing-=Dt;
        if(HuntPing<=0){Order(TEXT("autoPing"));HuntPing=1.f;}
    }
    else HuntPing=0;
    const AAFModel* Hero=Units.FindRef(HeroId).Get();
    if(!Hero)return;
    TArray<FString> Targets;
    for(const auto& Pair:Units)if(Pair.Value->Enemy)Targets.Add(Pair.Key);
    Targets.Sort([&](const FString& A,const FString& B){
        return FVector::DistSquared(Units[A]->Goal,Hero->Goal)<FVector::DistSquared(Units[B]->Goal,Hero->Goal);
    });
    if(Targets.IsEmpty()||(!HuntStatus.IsEmpty()&&FocusId.IsEmpty()))FocusId.Empty();
    else if(!Targets.Contains(FocusId))FocusId=Targets[0];
    else if(WasInputKeyJustPressed(EKeys::Tab))FocusId=Targets[(Targets.IndexOfByKey(FocusId)+1)%Targets.Num()];
    AttackTimer-=Dt;
    const FKey Keys[]={EKeys::One,EKeys::Two,EKeys::Three,EKeys::Four,EKeys::Five};
    int32 Slot=-1;
    if((IsInputKeyDown(EKeys::SpaceBar)||IsInputKeyDown(EKeys::LeftMouseButton))&&AttackTimer<=0)Slot=0;
    for(int32 I=0;I<5;I++)if(WasInputKeyJustPressed(Keys[I]))Slot=I+1;
    if(Slot>=0)
    {
        auto Msg=Order(TEXT("cast"));
        Msg->SetNumberField(TEXT("slot"),Slot);
        if(!FocusId.IsEmpty())Msg->SetStringField(TEXT("target"),FocusId);
        AttackTimer=.19f;
    }
    if(WasInputKeyJustPressed(EKeys::Q))Order(TEXT("potion"));
    if(WasInputKeyJustPressed(EKeys::E))Order(TEXT("claim"));
    if(WasInputKeyJustPressed(EKeys::B))Order(TEXT("buy"));
    if(WasInputKeyJustPressed(EKeys::LeftShift))Order(TEXT("book"))->SetStringField(TEXT("a"),TEXT("roll"));
    if(WasInputKeyJustPressed(EKeys::R))Order(TEXT("book"))->SetStringField(TEXT("a"),TEXT("ultimate"));
    if(WasInputKeyJustPressed(EKeys::PageUp))Order(TEXT("travel"))->SetNumberField(TEXT("zone"),FMath::Min(9,Region+1));
    if(WasInputKeyJustPressed(EKeys::PageDown))Order(TEXT("travel"))->SetNumberField(TEXT("zone"),FMath::Max(0,Region-1));
    if(WasInputKeyJustPressed(EKeys::H))Order(TEXT("travel"))->SetNumberField(TEXT("zone"),9);
}
void AAFController::PlayerTick(float Dt)
{
    Super::PlayerTick(Dt);
    if(!Camera||!IsLocalController())return;
    if(Job<0)
    {
        if(WasInputKeyJustPressed(EKeys::One))Job=0;
        if(WasInputKeyJustPressed(EKeys::Two))Job=1;
        if(WasInputKeyJustPressed(EKeys::Three))Job=2;
        if(Job<0)return;
        Status=TEXT("Joining the realm...");
    }
    if(Ready)HandleInput(Dt);
    PollTimer-=Dt;
    if(PollTimer<=0&&!InFlight){PollTimer=.055f;Poll();}
    for(const auto& Pair:Units)Pair.Value->Animate(Dt);
    if(AAFModel* Hero=Units.FindRef(HeroId).Get())
    {
        const FRotator ViewRot(Pitch,Orbit,0);
        const FVector Aim=Hero->GetActorLocation()+FVector(0,0,136);
        Camera->SetActorLocationAndRotation(Aim-ViewRot.Vector()*Zoom,ViewRot);
    }
}

void AAFHud::DrawHUD()
{
    Super::DrawHUD();
    auto* PC=Cast<AAFController>(GetOwningPlayerController());
    if(!PC||!Canvas)return;
    const float W=Canvas->SizeX,H=Canvas->SizeY;
    const FLinearColor Ink(.008f,.018f,.033f,.86f),Gold(.97f,.72f,.34f),White(.96f,.95f,.89f);
    auto Label=[&](const FString& S,float X,float Y,float Size,FLinearColor Tint){
        DrawText(S,Tint,X,Y,nullptr,Size);
    };
    if(!PC->Ready)
    {
        const float X=W*.5f-224,Y=H*.5f-96;
        DrawRect(Ink,X,Y,448,192);
        DrawRect(Gold,X,Y,448,2);
        Label(TEXT("A E T H E R F A L L"),X+28,Y+22,2.25f,Gold);
        Label(PC->Status,X+28,Y+76,1.15f,White);
        Label(TEXT("1  Vanguard      2  Ranger      3  Arcanist"),X+28,Y+121,1.28f,White);
        return;
    }
    for(const auto& Pair:PC->Units)
    {
        if(Pair.Key==PC->HeroId)continue;
        const AAFModel* U=Pair.Value.Get();
        FVector2D P;
        if(!PC->ProjectWorldLocationToScreen(U->GetActorLocation()+FVector(0,0,U->Height),P,true))continue;
        const bool Selected=Pair.Key==PC->FocusId;
        if(!Selected&&FVector::DistSquared(PC->Camera->GetActorLocation(),U->GetActorLocation())>2250000)continue;
        DrawRect(Selected?Gold:Ink,P.X-36,P.Y,72,7);
        DrawRect(U->Enemy?FLinearColor(.8f,.08f,.05f):FLinearColor(.17f,.66f,.4f),P.X-34,P.Y+2,68*U->Health,3);
        Label(U->Label,P.X-29,P.Y-19,1,Selected?Gold:White);
    }
    DrawRect(Ink,22,22,305,115);
    Label(FString::Printf(TEXT("%s   Lv.%d    Zone %d"),ClassNameFor(PC->Job),PC->Level,PC->Region+1),34,30,1.34f,Gold);
    auto Bar=[&](float Y,float Percent,FLinearColor Color){
        DrawRect(FLinearColor::Black,35,Y,276,9);DrawRect(Color,35,Y,276*FMath::Clamp(Percent,0.f,1.f),9);
    };
    Bar(58,PC->HP,FLinearColor(.81f,.098f,.078f));
    Bar(73,PC->MP,FLinearColor(.046f,.34f,.91f));
    Bar(88,PC->XP,Gold);
    Label(FString::Printf(TEXT("%d gold     %d potions     %d online"),PC->Gold,PC->Potions,PC->Online),35,106,1.05f,White);
    if(!PC->Dead)
    {
        const bool Active=!PC->HuntStatus.IsEmpty();
        const TCHAR* Mode=PC->Region>=9?TEXT("Field only"):
            !Active?TEXT("Off"):PC->HuntStatus==TEXT("chase")?TEXT("Approaching"):
            PC->HuntStatus==TEXT("fight")?TEXT("Fighting"):TEXT("Searching");
        const FLinearColor Accent=Active?FLinearColor(.33f,1.f,.72f):Gold;
        DrawRect(Ink,22,141,305,34);
        DrawRect(Accent,22,141,3,34);
        Label(FString::Printf(TEXT("[G]  Auto Play   |   %s"),Mode),35,149,1.12f,Accent);
    }
    const float X=W*.5f-191;
    DrawRect(Ink,X-12,H-90,406,74);
    for(int32 I=0;I<6;I++)
    {
        const float CD=PC->Cooldowns.IsValidIndex(I)?PC->Cooldowns[I]:0;
        const FString Key=I?FString::FromInt(I):TEXT("LMB");
        Label(CD>0?FString::Printf(TEXT("%.1f"),CD):Key,X+64*I+9,H-79,1.42f,CD>0?White:Gold);
    }
    Label(TEXT("Tab  target    Q  heal    Shift  dodge    E  claim    H  city"),X+2,H-44,1,White);
    if(PC->Dead)Label(TEXT("Fallen   |   Enter to revive"),W*.5f-140,H*.42f,2,Gold);
}
