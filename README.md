# บ้านแสงดาว 3D

เว็บแอปดูโมเดลบ้านและโครงสร้าง (Vite + three.js)

## ใช้งาน

ต้องมี Node.js

```powershell
npm install
npm run dev       # http://localhost:5173
npm test          # ตรวจว่าไฟล์ .glb มีเลเยอร์ครบ
npm run build     # ได้โฟลเดอร์ dist/ สำหรับอัปขึ้นเว็บเซิร์ฟเวอร์
```

เปิด `dist/index.html` ตรง ๆ จากเครื่องไม่ได้ ต้องเปิดผ่านเว็บเซิร์ฟเวอร์ (`npm run preview`)

## ภาษาและการใช้งาน

เปิดเว็บครั้งแรกจะเจอหน้าเลือกภาษา (ไทย / English) แล้วหน้าวิธีใช้งานสั้น ๆ ก่อนเข้าหน้าหลัก ปุ่ม **EN / ไทย** บนแถบเครื่องมือเปลี่ยนภาษาได้ทุกเมื่อ และหน้า BOQ ใช้ภาษาเดียวกัน รองรับคอมพิวเตอร์ แท็บเล็ต และมือถือ

ข้อความภาษาไทยในโค้ดเป็นต้นฉบับ ส่วนภาษาอังกฤษอยู่ที่ `src/en.js` ถ้าเพิ่มข้อความไทยใหม่ ต้องเพิ่มคำแปลที่นั่นด้วย `npm test` จะแจ้งถ้าขาด

## อัปขึ้น GitHub และเปิดเป็นเว็บ (GitHub Pages)

1. สร้าง repository ใหม่บน GitHub (ว่าง ไม่ต้องสร้าง README)
2. อัปไฟล์ด้วยวิธีใดวิธีหนึ่ง

**วิธีผ่านหน้าเว็บ (ไม่ต้องติดตั้งอะไร):** ในหน้า repository กด **uploading an existing file** แล้วลาก *ของข้างใน* โฟลเดอร์โปรเจกต์ (ไม่รวม `node_modules` และ `dist`) ไปวาง จากนั้นกด **Commit changes** ตรวจว่ามีไฟล์ `.github/workflows/deploy.yml` ติดไปด้วย ถ้าไม่มี ให้กด **Add file > Create new file** พิมพ์ชื่อ `.github/workflows/deploy.yml` แล้ววางเนื้อหาจากไฟล์นั้น

**วิธีใช้ Git** (ต้องติดตั้ง Git ก่อน) สั่งทีละคำสั่งในโฟลเดอร์โปรเจกต์ แทน `<ชื่อผู้ใช้>` และ `<ชื่อ-repo>`

```powershell
git init -b main
git add .
git commit -m "Saengdao house 3D viewer"
git remote add origin https://github.com/<ชื่อผู้ใช้>/<ชื่อ-repo>.git
git push -u origin main
```

3. บน GitHub ไปที่ **Settings > Pages > Build and deployment > Source** เลือก **GitHub Actions**
4. ไปที่แท็บ **Actions** เลือก *Deploy to GitHub Pages* แล้วกด **Run workflow** (ครั้งต่อไปจะรันเองเมื่อ push เข้า `main`)
5. เว็บจะอยู่ที่ `https://<ชื่อผู้ใช้>.github.io/<ชื่อ-repo>/`

GitHub Pages ของบัญชีฟรีใช้ได้กับ repository แบบ public เท่านั้น

## โครงสร้างโปรเจกต์

| ที่ | หน้าที่ |
|---|---|
| `src/layers.js` | รายการเลเยอร์และมุมมองสำเร็จรูป (แก้ชื่อปุ่มที่นี่) |
| `src/main.js` | ฉาก 3D และแผงควบคุม |
| `boq.html`, `src/boq.js` | หน้า BOQ (กรอกราคา ส่งออก CSV พิมพ์) |
| `tools/boq.py` | คำนวณปริมาณจากสคริปต์โมเดล ได้ `public/boq.json` (เพิ่มรายการที่นี่) ราคาประเมินอยู่ใน `PRICES` ไฟล์เดียวกัน |
| `src/sectionCut.js` | รูปตัด: ตัดโมเดลและระบายผิวตัด (ตำแหน่งแนวตัดตั้งต้นอยู่ที่ `SECTIONS` ใน `layers.js`) |
| `src/roofTiles.js` | ลายกระเบื้องหลังคา วาดด้วยโค้ด (ปรับขนาดแผ่นได้ที่ `TILE_W`, `COURSE`) |
| `public/models/` | ไฟล์โมเดล `.glb` |
| `blender/` | สคริปต์สร้างโมเดล |
| `tools/export_web.py` | ส่งออก `.glb` ใหม่จากสคริปต์ |

## สร้างโมเดลใหม่

ใช้ Blender 5.3 หลังแก้สคริปต์ใน `blender/` (การแก้ไขด้วยมือในไฟล์ `.blend` จะไม่ถูกนำมาด้วย)

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python tools/export_web.py
```

เสาเข็มในโมเดลวาดยาว 5 ม. เพื่อให้หมุนดูง่าย (ตามแบบยาว 18 ม.) ปรับได้ที่ `PILE_SHOWN` ใน `blender/build_structure.py`

โมเดลมีไว้เพื่อการแสดงผล ขนาดสำหรับก่อสร้างให้ดูจากแบบต้นฉบับ

## ลิขสิทธิ์และข้อจำกัดความรับผิดชอบ (Copyright & Disclaimer)

* ลิขสิทธิ์แบบแปลนบ้าน: ไฟล์แบบแปลนบ้านและเอกสารทางสถาปัตยกรรมบางส่วนในโปรเจกต์นี้ นำมาจากโครงการ "แบบบ้านยิ้มเพื่อประชาชน" จัดทำโดย สำนักการโยธา กรุงเทพมหานคร (Bangkok Metropolitan Administration - BMA) ซึ่งสงวนลิขสิทธิ์ตามกฎหมาย
* วัตถุประสงค์การใช้งาน: การเผยแพร่ไฟล์เหล่านี้ใน Repository มีวัตถุประสงค์เพื่อการศึกษา การวิจัย และการพัฒนาต่อยอดทางเทคโนโลยีเท่านั้น ไม่อนุญาตให้นำไฟล์แบบแปลนไปจำหน่าย จ่ายแจกเพื่อการค้า หรือแสวงหากำไรในเชิงพาณิชย์ ผู้ที่ต้องการนำแบบไปใช้ในการก่อสร้างจริง สามารถดาวน์โหลดต้นฉบับและติดต่อขอรับคำปรึกษาได้โดยตรงที่สำนักการโยธา กรุงเทพมหานคร
* ขอบเขตของซอฟต์แวร์: สัญญาอนุญาตของ Repository นี้ (License) ครอบคลุมเฉพาะส่วนของซอร์สโค้ด (Source Code) ที่ผู้พัฒนาเขียนขึ้นเองเท่านั้น ไม่ครอบคลุมถึงไฟล์แบบแปลนบ้านที่เป็นทรัพย์สินทางปัญญาของกรุงเทพมหานคร
* ข้อจำกัดความรับผิดชอบ (Disclaimer): ผู้พัฒนาโปรเจกต์ไม่มีส่วนเกี่ยวข้องอย่างเป็นทางการกับกรุงเทพมหานคร และไม่รับผิดชอบต่อความคลาดเคลื่อนของข้อมูลหรือความเสียหายใดๆ ที่อาจเกิดขึ้นจากการนำไฟล์ใน Repository นี้ไปใช้อ้างอิงในการก่อสร้างจริง

## Copyright & Disclaimer

* Architectural Plans Attribution: Certain architectural drawings and house plans included in this repository originate from the "Baan Yim for People" (แบบบ้านยิ้มเพื่อประชาชน) initiative, created and copyrighted by the Department of Public Works, Bangkok Metropolitan Administration (BMA), Thailand.
* Permitted Use: These files are included strictly for educational, research, and non-commercial software development purposes. Commercial distribution, resale, or monetization of the original architectural plans is strictly prohibited. For official construction use, please obtain the original documents directly from the BMA.
* License Scope: The open-source license of this repository applies solely to the original source code written by the project contributors and does not extend to the architectural assets owned by the BMA.
* Disclaimer: This project is not officially affiliated with, endorsed, or sponsored by the Bangkok Metropolitan Administration. The contributors assume no responsibility or liability for any errors, omissions, or damages resulting from the use of these plans for actual construction.
