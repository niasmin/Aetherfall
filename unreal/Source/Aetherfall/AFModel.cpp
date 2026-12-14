#include "AFModel.h"
#include "RealmData.h"
#include "Components/SceneComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"
#include "Misc/Compression.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "ProceduralMeshComponent.h"

AAFModel::AAFModel()
{
    RootComponent=CreateDefaultSubobject<USceneComponent>(TEXT("Origin"));
    PrimaryActorTick.bCanEverTick=false;
}

bool AAFModel::LoadModel(const FString& Asset)
{
    AssetName=Asset;
    TArray<uint8> Stored,Raw;
    const FString Path=FPaths::ProjectContentDir()/TEXT("Realm")/(Asset+TEXT(".afm"));
    if(!FFileHelper::LoadFileToArray(Stored,*Path)||Stored.Num()<9||
        FMemory::Memcmp(Stored.GetData(),"AFM1",4)!=0)return false;
    uint32 Len=0;
    FMemory::Memcpy(&Len,Stored.GetData()+4,4);
    if(!Len||Len>64*1024*1024)return false;
    Raw.SetNumUninitialized(static_cast<int32>(Len));
    if(!FCompression::UncompressMemory(NAME_Zlib,Raw.GetData(),Len,Stored.GetData()+8,Stored.Num()-8))return false;
    std::vector<AFData::Section> Sections;
    if(!AFData::Decode(Raw.GetData(),Len,Sections))return false;

    UProceduralMeshComponent* Fixed=nullptr;
    int32 FixedSlot=0;
    for(const auto& S:Sections)
    {
        const bool Animated=!S.Frames.empty();
        UProceduralMeshComponent* Mesh=Animated?nullptr:Fixed;
        if(!Mesh)
        {
            Mesh=NewObject<UProceduralMeshComponent>(this);
            Mesh->SetupAttachment(RootComponent);
            Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            Mesh->SetCanEverAffectNavigation(false);
            Mesh->RegisterComponent();
            if(!Animated)Fixed=Mesh;
        }
        const int32 Slot=Animated?0:FixedSlot++;
        TArray<FVector> Vertices,Normals;
        TArray<FVector2D> UV;
        TArray<int32> Faces;
        TArray<FProcMeshTangent> Tangents;
        TArray<FColor> Colors;
        Vertices.Reserve(S.Vertices.size());
        Normals.Reserve(S.Vertices.size());
        UV.Reserve(S.Vertices.size());
        for(const auto& V:S.Vertices)
        {
            Vertices.Emplace(V.x,V.y,V.z);
            Normals.Emplace(V.nx,V.ny,V.nz);
            UV.Emplace(V.u,V.v);
        }
        Faces.Reserve(S.Indices.size());
        for(auto Id:S.Indices)Faces.Add(static_cast<int32>(Id));
        // Compute a tangent basis in linear time, even for the dense terrain.
        TArray<FVector> Du,Dv;
        Du.Init(FVector::ZeroVector,Vertices.Num());
        Dv.Init(FVector::ZeroVector,Vertices.Num());
        for(int32 I=0;I<Faces.Num();I+=3)
        {
            const int32 A=Faces[I],B=Faces[I+1],C=Faces[I+2];
            const FVector E=Vertices[B]-Vertices[A],F=Vertices[C]-Vertices[A];
            const FVector2D U=UV[B]-UV[A],V=UV[C]-UV[A];
            const double D=U.X*V.Y-U.Y*V.X;
            if(FMath::Abs(D)<1.e-10)continue;
            const FVector T=(E*V.Y-F*U.Y)/D,W=(F*U.X-E*V.X)/D;
            for(int32 K=I;K<I+3;K++){Du[Faces[K]]+=T;Dv[Faces[K]]+=W;}
        }
        for(int32 I=0;I<Vertices.Num();I++)
        {
            FVector& N=Normals[I];
            if(!N.Normalize())N=FVector::UpVector;
            FVector T=Du[I]-N*FVector::DotProduct(N,Du[I]);
            if(!T.Normalize()){FVector Y; N.FindBestAxisVectors(T,Y);}
            Tangents.Emplace(T,FVector::DotProduct(FVector::CrossProduct(N,T),Dv[I])<0);
        }
        Mesh->CreateMeshSection(Slot,Vertices,Faces,Normals,UV,Colors,Tangents,false);
        const FString MatPath=FString::Printf(TEXT("/Game/Aether/M_%u.M_%u"),S.Material,S.Material);
        UMaterialInterface* Parent=LoadObject<UMaterialInterface>(nullptr,*MatPath);
        if(!Parent)Parent=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
        if(Parent)
        {
            UMaterialInstanceDynamic* M=UMaterialInstanceDynamic::Create(Parent,Mesh);
            M->SetVectorParameterValue(TEXT("Color"),FLinearColor(S.Color[0],S.Color[1],S.Color[2]));
            M->SetScalarParameterValue(TEXT("Roughness"),S.Roughness);
            M->SetScalarParameterValue(TEXT("Metal"),S.Metal);
            M->SetScalarParameterValue(TEXT("Glow"),S.Glow);
            Mesh->SetMaterial(Slot,M);
        }
        if(Animated)
        {
            FAFTrack& Track=Tracks.AddDefaulted_GetRef();
            Track.Mesh=Mesh;
            for(const auto& P:S.Frames)
            {
                FQuat Rotation(P.qx,P.qy,P.qz,P.qw);
                Rotation.Normalize();
                Track.Poses.Emplace(Rotation,FVector(P.x,P.y,P.z),FVector::OneVector);
            }
        }
    }
    return true;
}

void AAFModel::Animate(float Dt)
{
    const FVector Old=GetActorLocation();
    const bool Moving=FVector::DistSquared2D(Old,Goal)>9;
    if(Moving && Swing<=0)Facing=(Goal-Old).Rotation().Yaw;
    const FVector Next=FVector::DistSquared(Old,Goal)>640000?Goal:FMath::VInterpTo(Old,Goal,Dt,14);
    SetActorLocationAndRotation(Next,FMath::RInterpTo(GetActorRotation(),FRotator(0,Facing,0),Dt,13));
    Phase=FMath::Fmod(Phase+Dt*(Moving?1.846f:.57f),1.f);
    Swing=FMath::Max(0.f,Swing-Dt);
    const int32 Clip=Swing>0?2:Moving?1:0;
    const float Frame=Clip==2?15*(1-Swing/.51f):16*Phase;
    const int32 A=FMath::Clamp(FMath::FloorToInt(Frame),0,15);
    const int32 B=Clip==2?FMath::Min(A+1,15):(A+1)%16;
    for(const FAFTrack& Track:Tracks)
    {
        FTransform Pose;
        Pose.Blend(Track.Poses[Clip*16+A],Track.Poses[Clip*16+B],Frame-A);
        Track.Mesh->SetRelativeTransform(Pose);
    }
}
