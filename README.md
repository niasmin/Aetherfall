# Aetherfall • Unreal Engine 5.6

**สาขา ue5** เก็บโปรเจกต์ C++ รุ่นต้นแบบสำหรับ PC อ่าน [ขั้นตอนทำงานบน Windows](unreal/README.md) แล้วเรียก `unreal\Play-Windows.cmd` ยังไม่ได้คอมไพล์ใน Unreal Editor ลิงก์ด้านล่างเป็นเกมเว็บ Three.js รุ่นเดิม

## Aetherfall • ตำนานดาราร่วง

[เล่น Aetherfall 3D V15](https://niasmin.github.io/Aetherfall/aetherfall-3d/) · [เปิดโหมด Ultra](https://niasmin.github.io/Aetherfall/aetherfall-3d/?quality=ultra) · [เล่นรุ่น 2D](https://niasmin.github.io/Aetherfall/aetherfall/) · [คู่มือเกมและเซิร์ฟเวอร์](aetherfall/README.md) · [กราฟิกและการควบคุม 3D](aetherfall/THREE.md)

เกมบน GitHub Pages เป็นรุ่นเล่นคนเดียว เซฟเก็บในเบราว์เซอร์ ทั้งสองรุ่นใช้เซฟเดียวกันในโปรไฟล์เดียวกัน จึงควรเปิดตัวละครเดียวกันทีละแท็บ เซฟผู้เล่นบนเซิร์ฟเวอร์แยกจากเซฟในเบราว์เซอร์

## เริ่มพัฒนา

ใช้ Node.js 24 และเรียกคำสั่งจากโฟลเดอร์โครงการ

```sh
cd aetherfall
npm ci
npm test
npm run build
npm start
```

เปิด [localhost:3000](http://localhost:3000) เพื่อเล่นกับเซิร์ฟเวอร์ในเครื่อง ไฟล์เกมเดี่ยวอยู่ที่ `aetherfall/dist/Aetherfall.html`

## สาขาและการเผยแพร่

| สาขา | เนื้อหา |
| --- | --- |
| `main` | สาขาหลักสำหรับพัฒนาต่อ เริ่มต้นจาก 3D Ultra |
| `aetherfall-3d` | รุ่น 3D ตอนแยกโครงการ |
| `aetherfall-realism` | รุ่น 2D 10.1 |
| `aetherfall-10`, `aetherfall-4`, `aetherfall-3-2` | รุ่นก่อนหน้า |
| `aetherfall-supabase` | รุ่นที่เพิ่มการจัดเก็บข้อมูลผ่าน PostgreSQL |
| `aetherfall-2` | รุ่นที่อยู่บนสาขา main ก่อนแยกโครงการ |
| `gh-pages` | ไฟล์เว็บไซต์รุ่นเดี่ยวใน `aetherfall-3d/` และ `aetherfall/` |

ตั้ง GitHub Pages ให้เผยแพร่จากรากของ `gh-pages` อัปเดตไฟล์ในโฟลเดอร์ของรุ่นที่ต้องการเท่านั้น เว็บไซต์รุ่น 2D ใช้ไฟล์ที่สร้างจาก `aetherfall-realism`

[Render Blueprint](render.yaml) ใช้โฟลเดอร์ `aetherfall` เป็น root directory สำหรับ Node.js ตรวจสอบและสำรองเซฟก่อนเปลี่ยนแหล่งโค้ดหรือปรับใช้เซิร์ฟเวอร์เดิม ดูขั้นตอนใน [คู่มือ](aetherfall/README.md) เก็บค่าการเชื่อมต่อและเซฟไว้นอก Git
