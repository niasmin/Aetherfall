#pragma once

#include <cstdint>
#include <cstring>
#include <cmath>
#include <vector>

// AFM1 is a little-endian zlib stream, prefixed with magic and uncompressed size.
// Plain C++ so the exact decoder can be tested outside an Unreal installation.
namespace AFData
{
struct Vertex { float x,y,z,nx,ny,nz,u,v; };
struct Pose { float x,y,z,qx,qy,qz,qw; };
static_assert(sizeof(Vertex)==32 && sizeof(Pose)==28);
struct Section
{
    std::uint32_t Material=0;
    float Color[3]{}, Roughness=0, Metal=0, Glow=0;
    std::vector<Vertex> Vertices;
    std::vector<std::uint32_t> Indices;
    std::vector<Pose> Frames;
};
struct Reader
{
    const std::uint8_t* Data;
    size_t Left;
    bool Read(void* Out,size_t Count)
    {
        if(Count>Left)return false;
        if(Count)std::memcpy(Out,Data,Count);
        Data+=Count; Left-=Count; return true;
    }
};
inline bool Decode(const std::uint8_t* Bytes,size_t Size,std::vector<Section>& Result)
{
    Reader R{Bytes,Size};
    std::uint32_t Parts=0;
    if(!R.Read(&Parts,4)||!Parts||Parts>2048)return false;
    std::vector<Section> Sections(Parts);
    for(auto& S:Sections)
    {
        std::uint32_t Header[4]{};
        if(!R.Read(Header,sizeof Header))return false;
        S.Material=Header[0];
        const auto V=Header[1], I=Header[2], F=Header[3];
        if(S.Material>512||!V||V>1500000||!I||I>4500000||I%3||(F!=0&&F!=48))return false;
        if(!R.Read(S.Color,12)||!R.Read(&S.Roughness,4)||!R.Read(&S.Metal,4)||!R.Read(&S.Glow,4))return false;
        if(R.Left<V*sizeof(Vertex)+I*4+F*sizeof(Pose))return false;
        S.Vertices.resize(V); S.Indices.resize(I); S.Frames.resize(F);
        if(!R.Read(S.Vertices.data(),V*sizeof(Vertex))||!R.Read(S.Indices.data(),I*4)||!R.Read(S.Frames.data(),F*sizeof(Pose)))return false;
        for(auto Id:S.Indices)if(Id>=V)return false;
    }
    if(R.Left!=0)return false;
    Result.swap(Sections);
    return true;
}
inline double Smooth(double A,double B,double X)
{
    double T=(X-A)/(B-A);
    if(T<0)return 0;
    if(T>1)return 1;
    return T*T*(3-2*T);
}
// The server measures the map in 1/35 metre units, with +Y towards the south.
inline double Ground(double X,double Z,int Zone)
{
    const double Base=.235*std::sin(X*.34)*std::cos(Z*.36)+.106*std::sin(Z*.78+X*.28);
    if(Zone!=0&&Zone!=1&&Zone!=5&&Zone!=6&&Zone!=9)return Base;
    double Bank=Smooth(-.28,.67,std::abs(Z+6.6-.56*std::sin(X*.42))-1.94-.42*std::sin(X*.68));
    return Base*Bank+(.118-.42*Smooth(1.52,2.3,std::abs(X+1.08)))*(1-Bank);
}
}
