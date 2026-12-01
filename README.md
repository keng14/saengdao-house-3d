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

## ที่มาของแบบ

โมเดลสร้างจากแบบบ้าน "แสงดาว" โครงการแบบบ้านยิ้มเพื่อประชาชน กรุงเทพมหานคร
โดยความอนุเคราะห์แบบจากบริษัท แลนดี้ โฮม (ประเทศไทย) จำกัด

## โครงสร้างโปรเจกต์

| ที่ | หน้าที่ |
|---|---|
| `src/layers.js` | รายการเลเยอร์และมุมมองสำเร็จรูป (แก้ชื่อปุ่มที่นี่) |
| `src/main.js` | ฉาก 3D และแผงควบคุม |
| `public/models/` | ไฟล์โมเดล `.glb` |
| `blender/` | สคริปต์สร้างโมเดล |
| `tools/export_web.py` | ส่งออก `.glb` ใหม่จากสคริปต์ |

## สร้างโมเดลใหม่

ใช้ Blender 5.3 หลังแก้สคริปต์ใน `blender/` (การแก้ไขด้วยมือในไฟล์ `.blend` จะไม่ถูกนำมาด้วย)

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --factory-startup --python-exit-code 1 --python tools/export_web.py
```

โมเดลมีไว้เพื่อการแสดงผล ขนาดสำหรับก่อสร้างให้ดูจากแบบต้นฉบับ
