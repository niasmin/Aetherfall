#include "../Source/Aetherfall/RealmData.h"
#include <zlib.h>
#include <fstream>
#include <iostream>
#include <iterator>
#include <cassert>
int main(int argc,char** argv){
    std::size_t triangles=0,parts=0,clips=0;
    assert(argc==46);
    for(int i=1;i<argc;i++){
        std::ifstream in(argv[i],std::ios::binary);
        std::vector<unsigned char> bytes(std::istreambuf_iterator<char>(in),{});
        assert(bytes.size()>8&&std::memcmp(bytes.data(),"AFM1",4)==0);
        std::uint32_t n=0;std::memcpy(&n,&bytes[4],4);
        assert(n>0&&n<64*1024*1024);
        uLongf len=n;
        std::vector<unsigned char> raw(n);
        assert(uncompress(raw.data(),&len,&bytes[8],bytes.size()-8)==Z_OK&&len==n);
        std::vector<AFData::Section> sections;
        assert(AFData::Decode(raw.data(),n,sections));
        assert(!AFData::Decode(raw.data(),n-1,sections));
        for(auto& s:sections){
            parts++;triangles+=s.Indices.size()/3;
            assert(s.Material<22);
            for(auto& p:s.Vertices){
                assert(std::isfinite(p.x+p.y+p.z+p.nx+p.ny+p.nz+p.u+p.v));
                assert(std::abs(p.z)<20000);
            }
            if(s.Frames.size())clips+=3;
            for(auto& q:s.Frames)assert(std::abs(q.qx*q.qx+q.qy*q.qy+q.qz*q.qz+q.qw*q.qw-1.)<.002);
        }
    }
    assert(std::abs(AFData::Ground(0,0,0))<.001);
    assert(AFData::Ground(-1,-6.6,0)>.08);
    assert(AFData::Ground(6,-6.6,0)<-.25);
    std::cout<<"Decoded 45 files, "<<parts<<" sections, "<<triangles<<" triangles, "<<clips<<" part clips\n";
}
